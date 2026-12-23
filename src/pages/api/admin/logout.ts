import type { APIRoute } from 'astro';
import { config } from '../../../server/config';
import { clearSessionCookie, deleteAdminSession } from '../../../server/auth/session';

export const POST: APIRoute = async ({ cookies }) => {
  const token = cookies.get(config.sessionCookieName)?.value;
  await deleteAdminSession(token).catch(() => undefined);
  clearSessionCookie(cookies);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
