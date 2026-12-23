import type { APIRoute } from 'astro';
import { z } from 'zod';
import {
  getInquiryByIdWithReplies,
  markInquiryRead,
  updateInquiryStatus,
} from '../../../../server/db/repository';

const statusSchema = z.object({
  status: z.enum(['pending', 'answered', 'closed']),
});

export const GET: APIRoute = async ({ params }) => {
  const id = params.id;
  if (!id) {
    return new Response(JSON.stringify({ error: '잘못된 문의 ID입니다.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const data = await getInquiryByIdWithReplies(id);
  if (!data) {
    return new Response(JSON.stringify({ error: '문의를 찾을 수 없습니다.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  if (!data.inquiry.isReadByAdmin) {
    await markInquiryRead(id);
    data.inquiry.isReadByAdmin = true;
  }

  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = params.id;
  if (!id) {
    return new Response(JSON.stringify({ error: '잘못된 문의 ID입니다.' }), {
      status: 400,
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

  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: '유효하지 않은 상태 값입니다.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const updated = await updateInquiryStatus(id, parsed.data.status);
  if (!updated) {
    return new Response(JSON.stringify({ error: '문의를 찾을 수 없습니다.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  return new Response(JSON.stringify({ ok: true, status: parsed.data.status }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
