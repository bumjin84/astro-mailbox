import type { APIRoute } from 'astro';
import { ensureSchema, query } from '../../server/db/pool';

export const GET: APIRoute = async () => {
  try {
    await ensureSchema();
    await query('SELECT 1');
    return new Response(JSON.stringify({ ok: true, db: 'connected' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch (err) {
    console.error('[health] DB check failed:', err);
    return new Response(JSON.stringify({ ok: false, db: 'disconnected' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
};
