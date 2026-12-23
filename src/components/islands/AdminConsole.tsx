import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

type InquiryStatus = 'pending' | 'answered' | 'closed';

interface InquirySummary {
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

interface ReplyItem {
  id: string;
  inquiryId: string;
  senderRole: 'visitor' | 'admin';
  senderName: string;
  body: string;
  createdAt: string;
}

interface VisitItem {
  id: string;
  path: string;
  method: string;
  referer: string | null;
  userAgent: string | null;
  deviceType: string;
  ipHashShort: string;
  createdAt: string;
}

interface PathCount {
  path: string;
  count: number;
}

export interface DashboardData {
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

interface ToastItem {
  id: string;
  title: string;
  body: string;
}

const STATUS_LABEL: Record<InquiryStatus, string> = {
  pending: '답변 대기',
  answered: '답변 완료',
  closed: '종료',
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore autoplay restrictions
  }
}

export default function AdminConsole({ initialData }: { initialData: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [tab, setTab] = useState<'inquiries' | 'visits'>('inquiries');
  const [statusFilter, setStatusFilter] = useState<'all' | InquiryStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(initialData.inquiries[0]?.id ?? null);
  const [selectedDetail, setSelectedDetail] = useState<{
    inquiry: InquirySummary;
    replies: ReplyItem[];
  } | null>(null);

  const [replyBody, setReplyBody] = useState('');
  const [replyLoading, setReplyLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [sseState, setSseState] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);

  const selectedIdRef = useRef<string | null>(selectedId);
  selectedIdRef.current = selectedId;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const pushToast = useCallback((title: string, body: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, title, body }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const refreshDashboard = useCallback(async () => {
    const res = await fetch('/api/admin/dashboard');
    if (res.status === 401) {
      window.location.href = '/admin/login';
      return;
    }
    if (!res.ok) return;
    const next = (await res.json()) as DashboardData;
    setData(next);
  }, []);

  const loadInquiryDetail = useCallback(async (id: string) => {
    const res = await fetch(`/api/admin/inquiries/${encodeURIComponent(id)}`);
    if (!res.ok) return;
    const detail = (await res.json()) as { inquiry: InquirySummary; replies: ReplyItem[] };
    setSelectedDetail(detail);
    setData((prev) => ({
      ...prev,
      inquiries: prev.inquiries.map((item) =>
        item.id === id ? { ...item, isReadByAdmin: true } : item
      ),
      stats: {
        ...prev.stats,
        unreadInquiries: prev.inquiries.filter((i) => i.id !== id && !i.isReadByAdmin).length,
      },
    }));
  }, []);

  // Load initial selected inquiry detail
  useEffect(() => {
    if (selectedId) {
      void loadInquiryDetail(selectedId);
    }
  }, [selectedId, loadInquiryDetail]);

  // Update tab title with unread count
  useEffect(() => {
    const unread = data.stats.unreadInquiries;
    document.title =
      unread > 0 ? `(${unread}) 관리자 콘솔 — Astro Mailbox` : '관리자 콘솔 — Astro Mailbox';
  }, [data.stats.unreadInquiries]);

  // Check existing Web Push subscription state
  useEffect(() => {
    const supported =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setPushSupported(supported);
    if (!supported) return;

    navigator.serviceWorker
      .getRegistration('/sw.js')
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setPushSubscribed(Boolean(sub)))
      .catch(() => undefined);
  }, []);

  // Connect Server-Sent Events stream for real-time notifications
  useEffect(() => {
    const es = new EventSource('/api/admin/events');

    es.addEventListener('connected', () => {
      setSseState('connected');
    });

    const showDesktopAlert = (title: string, body: string) => {
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        document.hidden
      ) {
        new Notification(title, { body });
      }
    };

    es.addEventListener('inquiry:created', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as {
          inquiryId: string;
          ticketCode: string;
          authorName: string;
          title: string;
        };
        const toastTitle = `새 문의 도착 (${payload.ticketCode})`;
        const toastBody = `${payload.authorName}: ${payload.title}`;
        pushToast(toastTitle, toastBody);
        showDesktopAlert(toastTitle, toastBody);
        if (soundEnabledRef.current) playChime();
        void refreshDashboard();
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('reply:created', (event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as {
          inquiryId: string;
          ticketCode: string;
          senderRole: 'visitor' | 'admin';
          senderName: string;
          bodyPreview: string;
        };
        if (payload.senderRole === 'visitor') {
          const toastTitle = `추가 답글 도착 (${payload.ticketCode})`;
          const toastBody = `${payload.senderName}: ${payload.bodyPreview}`;
          pushToast(toastTitle, toastBody);
          showDesktopAlert(toastTitle, toastBody);
          if (soundEnabledRef.current) playChime();
        }
        void refreshDashboard();
        if (selectedIdRef.current === payload.inquiryId) {
          void loadInquiryDetail(payload.inquiryId);
        }
      } catch {
        // Ignore parse error
      }
    });

    es.addEventListener('visit:created', () => {
      void refreshDashboard();
    });

    es.onerror = () => {
      setSseState('reconnecting');
    };

    return () => {
      es.close();
    };
  }, [loadInquiryDetail, pushToast, refreshDashboard]);

  const handleTogglePush = async () => {
    if (!pushSupported) return;
    setPushBusy(true);
    setPushMessage(null);

    try {
      const registration = await navigator.serviceWorker.register('/sw.js');
      const existingSub = await registration.pushManager.getSubscription();

      if (existingSub) {
        await fetch('/api/admin/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existingSub.endpoint }),
        });
        await existingSub.unsubscribe();
        setPushSubscribed(false);
        setPushMessage('웹 푸시 구독이 해제되었습니다.');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushMessage('브라우저 알림 권한이 허용되지 않았습니다.');
        return;
      }

      const keyRes = await fetch('/api/admin/push/public-key');
      const { publicKey } = (await keyRes.json()) as { publicKey: string };

      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });

      const subJson = sub.toJSON();
      const saveRes = await fetch('/api/admin/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subJson),
      });

      if (!saveRes.ok) {
        throw new Error('구독 정보를 서버에 저장하지 못했습니다.');
      }

      setPushSubscribed(true);
      setPushMessage('웹 푸시 알림이 활성화되었습니다. 브라우저를 닫아도 알림을 받을 수 있습니다.');
    } catch (err) {
      setPushMessage(
        err instanceof Error ? err.message : '웹 푸시 설정 중 오류가 발생했습니다.'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    setPushMessage(null);
    try {
      const res = await fetch('/api/admin/push/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const result = (await res.json().catch(() => ({ sent: 0, failed: 0 }))) as {
        sent: number;
        failed: number;
      };
      if (!res.ok) {
        setPushMessage('테스트 푸시 발송에 실패했습니다.');
        return;
      }
      setPushMessage(`테스트 푸시 발송 완료 (성공 ${result.sent}건, 실패 ${result.failed}건)`);
    } catch {
      setPushMessage('테스트 푸시 발송에 실패했습니다.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleAdminReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDetail || !replyBody.trim()) return;

    setReplyLoading(true);
    setFeedback(null);

    try {
      const res = await fetch(
        `/api/admin/inquiries/${encodeURIComponent(selectedDetail.inquiry.id)}/reply`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ senderName: '관리자', body: replyBody }),
        }
      );
      if (!res.ok) {
        setFeedback('답변 등록에 실패했습니다.');
        return;
      }

      const json = (await res.json()) as { reply: ReplyItem; status: InquiryStatus };
      setSelectedDetail((prev) =>
        prev
          ? {
              inquiry: { ...prev.inquiry, status: 'answered', isReadByAdmin: true },
              replies: [...prev.replies, json.reply],
            }
          : prev
      );
      setReplyBody('');
      setFeedback('답변이 저장되었습니다. 방문자가 조회 코드로 확인할 수 있습니다.');
      void refreshDashboard();
    } catch {
      setFeedback('네트워크 오류가 발생했습니다.');
    } finally {
      setReplyLoading(false);
    }
  };

  const handleStatusChange = async (nextStatus: InquiryStatus) => {
    if (!selectedDetail) return;
    const res = await fetch(
      `/api/admin/inquiries/${encodeURIComponent(selectedDetail.inquiry.id)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      }
    );
    if (!res.ok) return;
    setSelectedDetail((prev) =>
      prev ? { ...prev, inquiry: { ...prev.inquiry, status: nextStatus } } : prev
    );
    void refreshDashboard();
  };

  const handleLogout = async () => {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    window.location.href = '/admin/login';
  };

  const filteredInquiries =
    statusFilter === 'all'
      ? data.inquiries
      : data.inquiries.filter((i) => i.status === statusFilter);

  return (
    <div>
      {/* Top Admin Toolbar */}
      <div className="admin-toolbar">
        <div className="toolbar-group">
          <span
            id="sse-status"
            className={`badge ${sseState === 'connected' ? 'badge-live' : 'badge-warn'}`}
          >
            {sseState === 'connected'
              ? '실시간 알림 연결됨 (SSE)'
              : sseState === 'connecting'
                ? '알림 연결 중...'
                : '재연결 중...'}
          </span>
          <button
            type="button"
            className={`btn btn-secondary btn-sm${soundEnabled ? ' btn-active' : ''}`}
            onClick={() => setSoundEnabled((prev) => !prev)}
          >
            {soundEnabled ? '알림음 켜짐' : '알림음 꺼짐'}
          </button>
        </div>

        <div className="toolbar-group">
          {pushSupported && (
            <>
              <button
                id="push-toggle-btn"
                type="button"
                className={`btn btn-secondary btn-sm${pushSubscribed ? ' btn-active' : ''}`}
                disabled={pushBusy}
                onClick={handleTogglePush}
              >
                {pushSubscribed ? '웹 푸시 구독 중' : '웹 푸시 켜기'}
              </button>
              {pushSubscribed && (
                <button
                  id="push-test-btn"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={pushBusy}
                  onClick={handleTestPush}
                >
                  테스트 푸시
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void refreshDashboard()}
          >
            새로고침
          </button>
          <button
            id="admin-logout-btn"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleLogout}
          >
            로그아웃
          </button>
        </div>
      </div>

      {pushMessage && (
        <div className="alert alert-success" role="status" style={{ marginBottom: '1rem' }}>
          {pushMessage}
        </div>
      )}

      {/* Summary Stats */}
      <div className="stats-strip">
        <div className="stat-card">
          <div className="stat-label">TODAY VISITS</div>
          <div id="admin-stat-today" className="stat-value">
            {data.stats.todayVisits}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">TOTAL VISITS</div>
          <div id="admin-stat-total" className="stat-value">
            {data.stats.totalVisits}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">UNREAD INQUIRIES</div>
          <div id="admin-stat-unread" className="stat-value">
            {data.stats.unreadInquiries}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">PENDING REPLIES</div>
          <div id="admin-stat-pending" className="stat-value">
            {data.stats.pendingInquiries}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tab-row" role="tablist">
        <button
          id="tab-inquiries"
          type="button"
          role="tab"
          aria-selected={tab === 'inquiries'}
          className={`tab-btn${tab === 'inquiries' ? ' active' : ''}`}
          onClick={() => setTab('inquiries')}
        >
          문의 · 답변 관리 ({data.stats.totalInquiries})
        </button>
        <button
          id="tab-visits"
          type="button"
          role="tab"
          aria-selected={tab === 'visits'}
          className={`tab-btn${tab === 'visits' ? ' active' : ''}`}
          onClick={() => setTab('visits')}
        >
          방문 히스토리 ({data.stats.totalVisits})
        </button>
      </div>

      {tab === 'inquiries' ? (
        <div className="admin-split">
          <div className="card">
            <div className="filter-pills">
              {(
                [
                  ['all', '전체'],
                  ['pending', '답변 대기'],
                  ['answered', '답변 완료'],
                  ['closed', '종료'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`pill-btn${statusFilter === key ? ' active' : ''}`}
                  onClick={() => setStatusFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredInquiries.length === 0 ? (
              <div className="empty-state">조건에 맞는 문의가 없습니다.</div>
            ) : (
              <div className="inquiry-list">
                {filteredInquiries.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`inquiry-item${selectedId === item.id ? ' selected' : ''}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <div className="inquiry-item-top">
                      <span className="inquiry-item-meta">{item.ticketCode}</span>
                      <span className={`badge badge-${item.status}`}>
                        {STATUS_LABEL[item.status]}
                      </span>
                    </div>
                    <div className="inquiry-item-title">
                      {!item.isReadByAdmin && <span className="unread-dot" aria-label="미확인" />}
                      <span>{item.title}</span>
                    </div>
                    <div className="inquiry-item-meta">
                      {item.authorName} · 답글 {item.replyCount} · {formatDateTime(item.updatedAt)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            {!selectedDetail ? (
              <div className="empty-state">왼쪽 목록에서 문의를 선택해 답변을 작성하세요.</div>
            ) : (
              <div>
                <div className="thread-head">
                  <div>
                    <h2 className="thread-title">{selectedDetail.inquiry.title}</h2>
                    <div className="thread-meta">
                      {selectedDetail.inquiry.ticketCode} · {selectedDetail.inquiry.authorName}
                      {selectedDetail.inquiry.authorContact
                        ? ` (${selectedDetail.inquiry.authorContact})`
                        : ''}
                    </div>
                  </div>
                  <select
                    id="admin-status-select"
                    className="select"
                    style={{ width: 'auto', padding: '0.35rem 0.65rem', fontSize: '0.84rem' }}
                    value={selectedDetail.inquiry.status}
                    onChange={(e) => void handleStatusChange(e.target.value as InquiryStatus)}
                  >
                    <option value="pending">답변 대기</option>
                    <option value="answered">답변 완료</option>
                    <option value="closed">종료</option>
                  </select>
                </div>

                <div className="messages">
                  <div className="msg">
                    <div className="msg-head">
                      <strong>{selectedDetail.inquiry.authorName} (방문자)</strong>
                      <span>{formatDateTime(selectedDetail.inquiry.createdAt)}</span>
                    </div>
                    <p className="msg-body">{selectedDetail.inquiry.message}</p>
                  </div>

                  {selectedDetail.replies.map((reply) => (
                    <div
                      key={reply.id}
                      className={`msg${reply.senderRole === 'admin' ? ' msg-admin' : ''}`}
                    >
                      <div className="msg-head">
                        <strong>
                          {reply.senderName}{' '}
                          {reply.senderRole === 'admin' ? '(관리자)' : '(방문자)'}
                        </strong>
                        <span>{formatDateTime(reply.createdAt)}</span>
                      </div>
                      <p className="msg-body">{reply.body}</p>
                    </div>
                  ))}
                </div>

                {feedback && (
                  <div
                    className="alert alert-success"
                    role="status"
                    style={{ marginBottom: '0.85rem' }}
                  >
                    {feedback}
                  </div>
                )}

                <form className="form-stack" onSubmit={handleAdminReply}>
                  <div className="field">
                    <label htmlFor="admin-reply-body">관리자 답변 작성</label>
                    <textarea
                      id="admin-reply-body"
                      className="textarea"
                      placeholder="방문자에게 전달할 답변을 작성해 주세요."
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      required
                      maxLength={3000}
                    />
                  </div>
                  <button
                    id="admin-reply-submit"
                    type="submit"
                    className="btn btn-primary"
                    disabled={replyLoading}
                  >
                    {replyLoading ? '저장 중...' : '답변 등록 (상태: 답변 완료)'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="card">
          <h2 className="card-title">방문 경로 집계</h2>
          <p className="card-desc">
            IP 주소는 원문 저장 없이 <code>HMAC-SHA256</code> 해시로 익명화해 저장됩니다.
          </p>

          {data.topPaths.length > 0 && (
            <div className="paths-grid">
              {data.topPaths.map((p) => (
                <div key={p.path} className="path-chip">
                  <span>{p.path}</span>
                  <strong>{p.count}</strong>
                </div>
              ))}
            </div>
          )}

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>시각</th>
                  <th>경로</th>
                  <th>기기</th>
                  <th>Referer</th>
                  <th>방문자 해시</th>
                </tr>
              </thead>
              <tbody>
                {data.recentVisits.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>
                      기록된 방문 로그가 없습니다.
                    </td>
                  </tr>
                ) : (
                  data.recentVisits.map((visit) => (
                    <tr key={visit.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
                        {formatDateTime(visit.createdAt)}
                      </td>
                      <td>
                        <code>{visit.path}</code>
                      </td>
                      <td>{visit.deviceType}</td>
                      <td style={{ maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {visit.referer || '-'}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>
                        {visit.ipHashShort}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Live Toast Stack */}
      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="assertive">
          {toasts.map((toast) => (
            <div key={toast.id} className="toast">
              <strong>{toast.title}</strong>
              <span>{toast.body}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
