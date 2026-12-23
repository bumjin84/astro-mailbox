import type { APIRoute } from 'astro';
import { z } from 'zod';
import { createAdminSession, setSessionCookie } from '../../../server/auth/session';
import { checkRateLimit, extractClientIp, verifyAdminPassword } from '../../../server/security';

const loginSchema = z.object({
  password: z.string().min(1, '비밀번호를 입력해 주세요.'),
});

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  const ip = extractClientIp(request, clientAddress);
  if (!checkRateLimit(`admin-login:${ip}`, 10, 5 * 60 * 1000)) {
    return new Response(
      JSON.stringify({ error: '로그인 시도가 너무 많습니다. 5분 후 다시 시도해 주세요.' }),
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

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({ error: parsed.error.issues[0]?.message || '비밀번호를 입력해 주세요.' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  if (!verifyAdminPassword(parsed.data.password)) {
    return new Response(JSON.stringify({ error: '관리자 비밀번호가 올바르지 않습니다.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const token = await createAdminSession('admin');
  setSessionCookie(cookies, token);

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
