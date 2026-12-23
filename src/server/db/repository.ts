import { ensureSchema, query } from './pool';
import { publish } from '../events/broker';
import { notifyAdminsPush } from '../push/webpush';
import { generateTicketCode } from '../security';

export type InquiryStatus = 'pending' | 'answered' | 'closed';
export type SenderRole = 'visitor' | 'admin';

export interface InquirySummary {
  id: string;
  ticketCode: string;
  authorName: string;
  authorContact: string | null;
  title: string;
  message: string;
  status: InquiryStatus;
  isReadByAdmin: boolean;
  replyCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReplyItem {
  id: string;
  inquiryId: string;
  senderRole: SenderRole;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface VisitItem {
  id: string;
  path: string;
  method: string;
  referer: string | null;
  userAgent: string | null;
  deviceType: string;
  ipHashShort: string;
  createdAt: string;
}

export interface PathCount {
  path: string;
  count: number;
}

export interface PublicStats {
  todayVisits: number;
  totalVisits: number;
  totalInquiries: number;
  answeredInquiries: number;
}

export interface AdminDashboardData {
  stats: {
    todayVisits: number;
    totalVisits: number;
    unreadInquiries: number;
    pendingInquiries: number;
    totalInquiries: number;
  };
  inquiries: InquirySummary[];
  recentVisits: VisitItem[];
  topPaths: PathCount[];
}

export async function recordVisit(input: {
  path: string;
  method: string;
  referer: string | null;
  userAgent: string | null;
  deviceType: string;
  ipHash: string;
}): Promise<void> {
  await ensureSchema();
  const res = await query<{ id: string; created_at: Date }>(
    `INSERT INTO visits (path, method, referer, user_agent, device_type, ip_hash)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id::text AS id, created_at`,
    [
      input.path.slice(0, 512),
      input.method.slice(0, 16),
      input.referer ? input.referer.slice(0, 512) : null,
      input.userAgent ? input.userAgent.slice(0, 512) : null,
      input.deviceType,
      input.ipHash,
    ]
  );

  if (res.rows[0]) {
    publish('visit:created', {
      id: res.rows[0].id,
      path: input.path,
      deviceType: input.deviceType,
      createdAt: res.rows[0].created_at.toISOString(),
    });
  }
}

export async function getPublicStats(): Promise<PublicStats> {
  await ensureSchema();
  const [visitStats, inquiryStats] = await Promise.all([
    query<{ today_visits: string; total_visits: string }>(`
      SELECT
        COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::text AS today_visits,
        COUNT(*)::text AS total_visits
      FROM visits
    `),
    query<{ total_inquiries: string; answered_inquiries: string }>(`
      SELECT
        COUNT(*)::text AS total_inquiries,
        COUNT(*) FILTER (WHERE status = 'answered')::text AS answered_inquiries
      FROM inquiries
    `),
  ]);

  return {
    todayVisits: Number(visitStats.rows[0]?.today_visits ?? 0),
    totalVisits: Number(visitStats.rows[0]?.total_visits ?? 0),
    totalInquiries: Number(inquiryStats.rows[0]?.total_inquiries ?? 0),
    answeredInquiries: Number(inquiryStats.rows[0]?.answered_inquiries ?? 0),
  };
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  await ensureSchema();

  const [visitStats, inquiryStats, inquiriesRes, visitsRes, topPathsRes] = await Promise.all([
    query<{ today_visits: string; total_visits: string }>(`
      SELECT
        COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::text AS today_visits,
        COUNT(*)::text AS total_visits
      FROM visits
    `),
    query<{ unread: string; pending: string; total: string }>(`
      SELECT
        COUNT(*) FILTER (WHERE is_read_by_admin = FALSE)::text AS unread,
        COUNT(*) FILTER (WHERE status = 'pending')::text AS pending,
        COUNT(*)::text AS total
      FROM inquiries
    `),
    query<{
      id: string;
      ticket_code: string;
      author_name: string;
      author_contact: string | null;
      title: string;
      message: string;
      status: InquiryStatus;
      is_read_by_admin: boolean;
      reply_count: string;
      created_at: Date;
      updated_at: Date;
    }>(`
      SELECT
        i.id::text AS id,
        i.ticket_code,
        i.author_name,
        i.author_contact,
        i.title,
        i.message,
        i.status,
        i.is_read_by_admin,
        COUNT(r.id)::text AS reply_count,
        i.created_at,
        i.updated_at
      FROM inquiries i
      LEFT JOIN inquiry_replies r ON r.inquiry_id = i.id
      GROUP BY i.id
      ORDER BY i.updated_at DESC
      LIMIT 100
    `),
    query<{
      id: string;
      path: string;
      method: string;
      referer: string | null;
      user_agent: string | null;
      device_type: string;
      ip_hash: string;
      created_at: Date;
    }>(`
      SELECT
        id::text AS id,
        path,
        method,
        referer,
        user_agent,
        device_type,
        ip_hash,
        created_at
      FROM visits
      ORDER BY created_at DESC
      LIMIT 60
    `),
    query<{ path: string; count: string }>(`
      SELECT path, COUNT(*)::text AS count
      FROM visits
      GROUP BY path
      ORDER BY COUNT(*) DESC
      LIMIT 8
    `),
  ]);

  return {
    stats: {
      todayVisits: Number(visitStats.rows[0]?.today_visits ?? 0),
      totalVisits: Number(visitStats.rows[0]?.total_visits ?? 0),
      unreadInquiries: Number(inquiryStats.rows[0]?.unread ?? 0),
      pendingInquiries: Number(inquiryStats.rows[0]?.pending ?? 0),
      totalInquiries: Number(inquiryStats.rows[0]?.total ?? 0),
    },
    inquiries: inquiriesRes.rows.map((row) => ({
      id: row.id,
      ticketCode: row.ticket_code,
      authorName: row.author_name,
      authorContact: row.author_contact,
      title: row.title,
      message: row.message,
      status: row.status,
      isReadByAdmin: row.is_read_by_admin,
      replyCount: Number(row.reply_count),
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    })),
    recentVisits: visitsRes.rows.map((row) => ({
      id: row.id,
      path: row.path,
      method: row.method,
      referer: row.referer,
      userAgent: row.user_agent,
      deviceType: row.device_type,
      ipHashShort: row.ip_hash.slice(0, 10),
      createdAt: row.created_at.toISOString(),
    })),
    topPaths: topPathsRes.rows.map((row) => ({
      path: row.path,
      count: Number(row.count),
    })),
  };
}

export async function createInquiry(input: {
  authorName: string;
  authorContact?: string;
  title: string;
  message: string;
}): Promise<InquirySummary> {
  await ensureSchema();

  let lastErr: unknown;
  for (let attempt = 0; attempt < 5; attempt++) {
    const ticketCode = generateTicketCode();
    try {
      const res = await query<{
        id: string;
        ticket_code: string;
        author_name: string;
        author_contact: string | null;
        title: string;
        message: string;
        status: InquiryStatus;
        is_read_by_admin: boolean;
        created_at: Date;
        updated_at: Date;
      }>(
        `INSERT INTO inquiries (ticket_code, author_name, author_contact, title, message)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING
           id::text AS id,
           ticket_code,
           author_name,
           author_contact,
           title,
           message,
           status,
           is_read_by_admin,
           created_at,
           updated_at`,
        [
          ticketCode,
          input.authorName,
          input.authorContact || null,
          input.title,
          input.message,
        ]
      );

      const row = res.rows[0];
      const summary: InquirySummary = {
        id: row.id,
        ticketCode: row.ticket_code,
        authorName: row.author_name,
        authorContact: row.author_contact,
        title: row.title,
        message: row.message,
        status: row.status,
        isReadByAdmin: row.is_read_by_admin,
        replyCount: 0,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      };

      publish('inquiry:created', {
        inquiryId: summary.id,
        ticketCode: summary.ticketCode,
        authorName: summary.authorName,
        title: summary.title,
        createdAt: summary.createdAt,
      });

      void notifyAdminsPush({
        title: `[새 문의] ${summary.authorName}`,
        body: `${summary.title} (${summary.ticketCode})`,
        url: '/admin',
        tag: `inquiry-${summary.id}`,
      }).catch((err) => {
        console.warn('[astro-mailbox] push notification failed:', err);
      });

      return summary;
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === '23505') {
        lastErr = err;
        continue;
      }
      throw err;
    }
  }
  throw lastErr ?? new Error('Failed to generate unique ticket code');
}

function mapReplyRow(row: {
  id: string;
  inquiry_id: string;
  sender_role: SenderRole;
  sender_name: string;
  body: string;
  created_at: Date;
}): ReplyItem {
  return {
    id: row.id,
    inquiryId: row.inquiry_id,
    senderRole: row.sender_role,
    senderName: row.sender_name,
    body: row.body,
    createdAt: row.created_at.toISOString(),
  };
}

export async function getInquiryByTicketCode(ticketCode: string): Promise<{
  inquiry: Omit<InquirySummary, 'authorContact' | 'isReadByAdmin'>;
  replies: ReplyItem[];
} | null> {
  await ensureSchema();
  const normalized = ticketCode.trim().toUpperCase();
  const inquiryRes = await query<{
    id: string;
    ticket_code: string;
    author_name: string;
    title: string;
    message: string;
    status: InquiryStatus;
    created_at: Date;
    updated_at: Date;
  }>(
    `SELECT
       id::text AS id,
       ticket_code,
       author_name,
       title,
       message,
       status,
       created_at,
       updated_at
     FROM inquiries
     WHERE ticket_code = $1
     LIMIT 1`,
    [normalized]
  );

  if (inquiryRes.rowCount === 0) return null;
  const row = inquiryRes.rows[0];

  const repliesRes = await query<{
    id: string;
    inquiry_id: string;
    sender_role: SenderRole;
    sender_name: string;
    body: string;
    created_at: Date;
  }>(
    `SELECT
       id::text AS id,
       inquiry_id::text AS inquiry_id,
       sender_role,
       sender_name,
       body,
       created_at
     FROM inquiry_replies
     WHERE inquiry_id = $1
     ORDER BY created_at ASC`,
    [row.id]
  );

  return {
    inquiry: {
      id: row.id,
      ticketCode: row.ticket_code,
      authorName: row.author_name,
      title: row.title,
      message: row.message,
      status: row.status,
      replyCount: repliesRes.rows.length,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    },
    replies: repliesRes.rows.map(mapReplyRow),
  };
}

export async function getInquiryByIdWithReplies(id: string): Promise<{
  inquiry: InquirySummary;
  replies: ReplyItem[];
} | null> {
  await ensureSchema();
  if (!/^\d+$/.test(id)) return null;

  const inquiryRes = await query<{
    id: string;
    ticket_code: string;
    author_name: string;
    author_contact: string | null;
    title: string;
    message: string;
    status: InquiryStatus;
    is_read_by_admin: boolean;
    created_at: Date;
    updated_at: Date;
  }>(
    `SELECT
       id::text AS id,
       ticket_code,
       author_name,
       author_contact,
       title,
       message,
       status,
       is_read_by_admin,
       created_at,
       updated_at
     FROM inquiries
     WHERE id = $1
     LIMIT 1`,
    [id]
  );

  if (inquiryRes.rowCount === 0) return null;
  const row = inquiryRes.rows[0];

  const repliesRes = await query<{
    id: string;
    inquiry_id: string;
    sender_role: SenderRole;
    sender_name: string;
    body: string;
    created_at: Date;
  }>(
    `SELECT
       id::text AS id,
       inquiry_id::text AS inquiry_id,
       sender_role,
       sender_name,
       body,
       created_at
     FROM inquiry_replies
     WHERE inquiry_id = $1
     ORDER BY created_at ASC`,
    [id]
  );

  return {
    inquiry: {
      id: row.id,
      ticketCode: row.ticket_code,
      authorName: row.author_name,
      authorContact: row.author_contact,
      title: row.title,
      message: row.message,
      status: row.status,
      isReadByAdmin: row.is_read_by_admin,
      replyCount: repliesRes.rows.length,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    },
    replies: repliesRes.rows.map(mapReplyRow),
  };
}

export async function markInquiryRead(id: string): Promise<void> {
  await ensureSchema();
  if (!/^\d+$/.test(id)) return;
  await query('UPDATE inquiries SET is_read_by_admin = TRUE WHERE id = $1', [id]);
}

export async function updateInquiryStatus(
  id: string,
  status: InquiryStatus
): Promise<boolean> {
  await ensureSchema();
  if (!/^\d+$/.test(id)) return false;
  const res = await query(
    'UPDATE inquiries SET status = $1, is_read_by_admin = TRUE, updated_at = NOW() WHERE id = $2',
    [status, id]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function addReply(input: {
  inquiryId: string;
  ticketCode: string;
  senderRole: SenderRole;
  senderName: string;
  body: string;
}): Promise<ReplyItem> {
  await ensureSchema();
  const res = await query<{
    id: string;
    inquiry_id: string;
    sender_role: SenderRole;
    sender_name: string;
    body: string;
    created_at: Date;
  }>(
    `INSERT INTO inquiry_replies (inquiry_id, sender_role, sender_name, body)
     VALUES ($1, $2, $3, $4)
     RETURNING
       id::text AS id,
       inquiry_id::text AS inquiry_id,
       sender_role,
       sender_name,
       body,
       created_at`,
    [input.inquiryId, input.senderRole, input.senderName, input.body]
  );

  if (input.senderRole === 'admin') {
    await query(
      `UPDATE inquiries
       SET status = 'answered', is_read_by_admin = TRUE, updated_at = NOW()
       WHERE id = $1`,
      [input.inquiryId]
    );
  } else {
    await query(
      `UPDATE inquiries
       SET status = 'pending', is_read_by_admin = FALSE, updated_at = NOW()
       WHERE id = $1`,
      [input.inquiryId]
    );
  }

  const reply = mapReplyRow(res.rows[0]);
  const bodyPreview = reply.body.length > 80 ? `${reply.body.slice(0, 80)}…` : reply.body;

  publish('reply:created', {
    inquiryId: input.inquiryId,
    ticketCode: input.ticketCode,
    senderRole: input.senderRole,
    senderName: input.senderName,
    bodyPreview,
    createdAt: reply.createdAt,
  });

  if (input.senderRole === 'visitor') {
    void notifyAdminsPush({
      title: `[추가 답글] ${input.senderName} (${input.ticketCode})`,
      body: bodyPreview,
      url: '/admin',
      tag: `reply-${input.inquiryId}`,
    }).catch((err) => {
      console.warn('[astro-mailbox] push notification failed:', err);
    });
  }

  return reply;
}
