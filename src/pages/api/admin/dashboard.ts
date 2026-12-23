import type { APIRoute } from 'astro';
import { getAdminDashboardData } from '../../../server/db/repository';

export const GET: APIRoute = async () => {
  const data = await getAdminDashboardData();
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
