import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';
import { config } from '../config';
import { ensureSchema, query } from '../db/pool';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

const globalForPush = globalThis as typeof globalThis & {
  __mailboxVapidKeys?: VapidKeys;
};

export async function getVapidKeys(): Promise<VapidKeys> {
  if (config.vapidPublicKey && config.vapidPrivateKey) {
    return {
      publicKey: config.vapidPublicKey,
      privateKey: config.vapidPrivateKey,
    };
  }

  if (globalForPush.__mailboxVapidKeys) {
    return globalForPush.__mailboxVapidKeys;
  }

  await ensureSchema();

  const existing = await query<{ key: string; value: string }>(
    `SELECT key, value FROM app_settings WHERE key IN ('vapid_public_key', 'vapid_private_key')`
  );
  const map = new Map(existing.rows.map((r) => [r.key, r.value]));
  let publicKey = map.get('vapid_public_key');
  let privateKey = map.get('vapid_private_key');

  if (!publicKey || !privateKey) {
    const generated = generateVAPIDKeys();
    await query(
      `INSERT INTO app_settings (key, value)
       VALUES ('vapid_public_key', $1), ('vapid_private_key', $2)
       ON CONFLICT (key) DO NOTHING`,
      [generated.publicKey, generated.privateKey]
    );
    const reread = await query<{ key: string; value: string }>(
      `SELECT key, value FROM app_settings WHERE key IN ('vapid_public_key', 'vapid_private_key')`
    );
    const rereadMap = new Map(reread.rows.map((r) => [r.key, r.value]));
    publicKey = rereadMap.get('vapid_public_key') || generated.publicKey;
    privateKey = rereadMap.get('vapid_private_key') || generated.privateKey;
  }

  globalForPush.__mailboxVapidKeys = { publicKey, privateKey };
  return globalForPush.__mailboxVapidKeys;
}

export async function saveSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string | null;
}): Promise<void> {
  await ensureSchema();
  await query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_agent)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE
       SET p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth,
           user_agent = EXCLUDED.user_agent`,
    [input.endpoint, input.p256dh, input.auth, input.userAgent ?? null]
  );
}

export async function removeSubscription(endpoint: string): Promise<void> {
  await ensureSchema();
  await query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

export async function notifyAdminsPush(
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  await ensureSchema();
  const subsResult = await query<{ endpoint: string; p256dh: string; auth: string }>(
    'SELECT endpoint, p256dh, auth FROM push_subscriptions'
  );

  if (subsResult.rows.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const keys = await getVapidKeys();
  setVapidDetails(config.vapidSubject, keys.publicKey, keys.privateKey);

  const bodyString = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || '/admin',
    tag: payload.tag || 'astro-mailbox-alert',
  });

  const results = await Promise.allSettled(
    subsResult.rows.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyString
        );
      } catch (err: unknown) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await removeSubscription(sub.endpoint).catch(() => undefined);
        }
        throw err;
      }
    })
  );

  let sent = 0;
  let failed = 0;
  for (const r of results) {
    if (r.status === 'fulfilled') sent += 1;
    else failed += 1;
  }
  return { sent, failed };
}
