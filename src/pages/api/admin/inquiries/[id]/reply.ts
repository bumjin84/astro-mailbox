import type { APIRoute } from 'astro';
import { z } from 'zod';
import { addReply, getInquiryByIdWithReplies } from '../../../../../server/db/repository';

const replySchema = z.object({
  senderName: z.string().trim().min(1).max(60).optional().default('관리자'),
  body: z.string().trim().min(1, '답변 내용을 입력해 주세요.').max(3000),
});

export const POST: APIRoute = async ({ params, request }) => {
  const id = params.id;
  if (!id) {
    return new Response(JSON.stringify({ error: '잘못된 문의 ID입니다.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const found = await getInquiryByIdWithReplies(id);
  if (!found) {
    return new Response(JSON.stringify({ error: '문의를 찾을 수 없습니다.' }), {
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
    senderRole: 'admin',
    senderName: parsed.data.senderName,
    body: parsed.data.body,
  });

  return new Response(JSON.stringify({ reply, status: 'answered' }), {
    status: 201,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
