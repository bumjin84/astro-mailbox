const rawDatabaseUrl = process.env.DATABASE_URL;
const rawAdminPassword = process.env.ADMIN_PASSWORD;
const rawSessionSecret = process.env.SESSION_SECRET;

export const config = {
  databaseUrl: rawDatabaseUrl || 'postgres://mailbox:mailbox_pass@localhost:5432/mailbox',
  adminPassword: rawAdminPassword || 'admin1234!',
  sessionSecret: rawSessionSecret || 'dev-session-secret-change-me',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@localhost.local',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  sessionCookieName: 'mailbox_admin_session',
  sessionMaxAgeSeconds: 60 * 60 * 24 * 7,
};

let warnedDefaults = false;
export function warnIfUsingDefaultSecrets(): void {
  if (warnedDefaults) return;
  warnedDefaults = true;
  if (process.env.NODE_ENV === 'production') {
    if (!rawAdminPassword) {
      console.warn(
        '[astro-mailbox] ADMIN_PASSWORD is not set; using default development password. Set ADMIN_PASSWORD in production!'
      );
    }
    if (!rawSessionSecret) {
      console.warn(
        '[astro-mailbox] SESSION_SECRET is not set; using default development secret. Set SESSION_SECRET in production!'
      );
    }
  }
}
