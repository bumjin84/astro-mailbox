import { defineMiddleware } from 'astro:middleware';
import { config } from './server/config';
import { ensureSchema } from './server/db/pool';
import { validateAdminSession } from './server/auth/session';
import { recordVisit } from './server/db/repository';
import { detectDeviceType, extractClientIp, hashValue } from './server/security';

function shouldLogVisit(pathname: string, method: string, accept: string | null): boolean {
  if (method !== 'GET') return false;
  if (!accept || !accept.includes('text/html')) return false;
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/_astro/') ||
    pathname === '/sw.js' ||
    pathname === '/favicon.svg' ||
    pathname === '/favicon.ico' ||
    pathname === '/robots.txt'
  ) {
    return false;
  }
  return true;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { url, request, cookies } = context;
  const pathname = url.pathname;

  context.locals.isAdmin = false;
  context.locals.adminLabel = undefined;

  let schemaReady = false;
  try {
    await ensureSchema();
    schemaReady = true;
  } catch (err) {
    if (pathname !== '/api/health') {
      console.warn('[astro-mailbox] DB schema check skipped/failed:', err);
    }
  }

  if (schemaReady) {
    const token = cookies.get(config.sessionCookieName)?.value;
    if (token) {
      const session = await validateAdminSession(token).catch(() => ({ valid: false }));
      if (session.valid) {
        context.locals.isAdmin = true;
        context.locals.adminLabel = session.adminLabel;
      }
    }
  }

  // Protect admin API routes
  if (
    pathname.startsWith('/api/admin/') &&
    pathname !== '/api/admin/login' &&
    pathname !== '/api/admin/session'
  ) {
    if (!context.locals.isAdmin) {
      return new Response(JSON.stringify({ error: '관리자 인증이 필요합니다.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
  }

  // Protect admin pages
  if ((pathname === '/admin' || pathname.startsWith('/admin/')) && pathname !== '/admin/login') {
    if (!context.locals.isAdmin) {
      return context.redirect('/admin/login', 302);
    }
  }

  const response = await next();

  // Record public HTML visits asynchronously without slowing down responses
  if (
    schemaReady &&
    response.status < 400 &&
    shouldLogVisit(pathname, request.method, request.headers.get('accept'))
  ) {
    const userAgent = request.headers.get('user-agent') || '';
    const referer = request.headers.get('referer');
    const ip = extractClientIp(request, context.clientAddress);

    void recordVisit({
      path: pathname,
      method: request.method,
      referer,
      userAgent,
      deviceType: detectDeviceType(userAgent),
      ipHash: hashValue(ip),
    }).catch((err) => {
      console.warn('[astro-mailbox] visit logging failed:', err);
    });
  }

  return response;
});
