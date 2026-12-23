import type { APIRoute } from 'astro';
import { notifyAdminsPush } from '../../../../server/push/webpush';

export const POST: APIRoute = async () => {
  const result = await notifyAdminsPush({
    title: '테스트 알림 · Astro Mailbox',
    body: '웹 푸시 구독이 정상적으로 연결되어 있습니다.',
    url: '/admin',
    tag: 'mailbox-test-push',
  });

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
