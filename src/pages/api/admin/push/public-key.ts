import type { APIRoute } from 'astro';
import { getVapidKeys } from '../../../../server/push/webpush';

export const GET: APIRoute = async () => {
  const { publicKey } = await getVapidKeys();
  return new Response(JSON.stringify({ publicKey }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
