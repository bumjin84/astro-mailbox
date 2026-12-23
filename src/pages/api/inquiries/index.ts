import type { APIRoute } from 'astro';
import { z } from 'zod';
import { createInquiry } from '../../../server/db/repository';
import { checkRateLimit, extractClientIp } from '../../../server/security';

const createSchema = z.object({
  authorName: z.string().trim().min(1, '작성자 이름을 입력해 주세요.').max(60),
  authorContact: z.string().trim().max(120).optional().default(''),
  title: z.string().trim().min(1, '제목을 입력해 주세요.').max(120),
  message: z.string().trim().min(1, '문의 내용을 입력해 주세요.').max(3000),
});

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const ip = extractClientIp(request, clientAddress);
  if (!checkRateLimit(`inquiry:${ip}`, 15, 5 * 60 * 1000)) {
    return new Response(
      JSON.stringify({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' }),
      { status: 429, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: '유효한 JSON 요청이 아닙니다.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({
        error: parsed.error.issues[0]?.message || '입력값을 확인해 주세요.',
      }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  try {
    const inquiry = await createInquiry(parsed.data);
    return new Response(
      JSON.stringify({
        inquiry: {
          id: inquiry.id,
          ticketCode: inquiry.ticketCode,
          authorName: inquiry.authorName,
          title: inquiry.title,
          message: inquiry.message,
          status: inquiry.status,
          replyCount: inquiry.replyCount,
          createdAt: inquiry.createdAt,
          updatedAt: inquiry.updatedAt,
        },
        replies: [],
      }),
      { status: 201, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  } catch (err) {
    console.error('[api/inquiries] create failed:', err);
    return new Response(JSON.stringify({ error: '문의 저장 중 오류가 발생했습니다.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
};
