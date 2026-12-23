import crypto from 'node:crypto';
import { config } from './config';

export function hashValue(input: string): string {
  return crypto
    .createHmac('sha256', config.sessionSecret)
    .update(input)
    .digest('hex');
}

export function verifyAdminPassword(input: string): boolean {
  const actual = crypto.createHash('sha256').update(input).digest();
  const expected = crypto.createHash('sha256').update(config.adminPassword).digest();
  return crypto.timingSafeEqual(actual, expected);
}

export function generateTicketCode(): string {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MB-${suffix}`;
}

export function extractClientIp(request: Request, clientAddress?: string): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const firstHop = forwarded.split(',')[0]?.trim();
    if (firstHop) return firstHop;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return clientAddress || 'unknown';
}

export function detectDeviceType(userAgent: string): 'bot' | 'mobile' | 'tablet' | 'desktop' {
  const ua = userAgent.toLowerCase();
  if (/bot|crawler|spider|slurp|curl|wget|headless|uptime|healthcheck/.test(ua)) {
    return 'bot';
  }
  if (/ipad|tablet|playbook|silk/.test(ua)) {
    return 'tablet';
  }
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const globalForRate = globalThis as typeof globalThis & {
  __mailboxRateBuckets?: Map<string, RateBucket>;
};

const buckets = (globalForRate.__mailboxRateBuckets ??= new Map<string, RateBucket>());

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}
