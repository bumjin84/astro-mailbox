import type { APIRoute } from 'astro';
import { getInquiryByTicketCode } from '../../../server/db/repository';

export const GET: APIRoute = async ({ params }) => {
  const code = params.code?.trim();
  if (!code || !/^MB-[A-Z0-9]{4,12}$/i.test(code)) {
    return new Response(JSON.stringify({ error: '올바른 조회 코드(예: MB-A1B2C3)를 입력해 주세요.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const data = await getInquiryByTicketCode(code);
  if (!data) {
    return new Response(JSON.stringify({ error: '해당 조회 코드의 문의를 찾을 수 없습니다.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
