import type { APIRoute } from 'astro';
import { z } from 'zod';
import { addReply, getInquiryByTicketCode } from '../../../../server/db/repository';
import { checkRateLimit, extractClientIp } from '../../../../server/security';

const replySchema = z.object({
  senderName: z.string().trim().min(1, '이름을 입력해 주세요.').max(60),
  body: z.string().trim().min(1, '답글 내용을 입력해 주세요.').max(2000),
});

export const POST: APIRoute = async ({ params, request, clientAddress }) => {
  const ip = extractClientIp(request, clientAddress);
  if (!checkRateLimit(`reply:${ip}`, 20, 5 * 60 * 1000)) {
    return new Response(
      JSON.stringify({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' }),
      { status: 429, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const code = params.code?.trim();
  if (!code) {
    return new Response(JSON.stringify({ error: '조회 코드가 필요합니다.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const found = await getInquiryByTicketCode(code);
  if (!found) {
    return new Response(JSON.stringify({ error: '해당 문의를 찾을 수 없습니다.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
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

  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({ error: parsed.error.issues[0]?.message || '입력값을 확인해 주세요.' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const reply = await addReply({
    inquiryId: found.inquiry.id,
    ticketCode: found.inquiry.ticketCode,
    senderRole: 'visitor',
    senderName: parsed.data.senderName,
    body: parsed.data.body,
  });

  return new Response(JSON.stringify({ reply }), {
    status: 201,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
