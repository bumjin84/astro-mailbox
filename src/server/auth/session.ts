import crypto from 'node:crypto';
import type { AstroCookies } from 'astro';
import { config } from '../config';
import { query } from '../db/pool';
import { hashValue } from '../security';

export async function createAdminSession(adminLabel = 'admin'): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashValue(token);
  const expiresAt = new Date(Date.now() + config.sessionMaxAgeSeconds * 1000);

  await query(
    `INSERT INTO admin_sessions (token_hash, admin_label, expires_at)
     VALUES ($1, $2, $3)`,
    [tokenHash, adminLabel, expiresAt.toISOString()]
  );

  // Opportunistic cleanup of expired sessions
  void query('DELETE FROM admin_sessions WHERE expires_at <= NOW()').catch(() => undefined);

  return token;
}

export async function validateAdminSession(
  rawToken: string | undefined
): Promise<{ valid: boolean; adminLabel?: string }> {
  if (!rawToken) return { valid: false };
  const tokenHash = hashValue(rawToken);
  const result = await query<{ admin_label: string }>(
    `SELECT admin_label
     FROM admin_sessions
     WHERE token_hash = $1 AND expires_at > NOW()
     LIMIT 1`,
    [tokenHash]
  );

  if (result.rowCount === 0) {
    return { valid: false };
  }
  return { valid: true, adminLabel: result.rows[0].admin_label };
}

export async function deleteAdminSession(rawToken: string | undefined): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashValue(rawToken);
  await query('DELETE FROM admin_sessions WHERE token_hash = $1', [tokenHash]);
}

export function setSessionCookie(cookies: AstroCookies, token: string): void {
  cookies.set(config.sessionCookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: config.cookieSecure,
    maxAge: config.sessionMaxAgeSeconds,
  });
}

export function clearSessionCookie(cookies: AstroCookies): void {
  cookies.delete(config.sessionCookieName, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
  });
}
