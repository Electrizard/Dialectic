// GET /api/region: a short-lived, signed statement of where Vercel sees the
// request coming from, for the age check in states that require one
// (public.record_age_check verifies it). Only the country and region code are
// included: no IP address, nothing stored.
//
// Token: "<country>-<region>.<unix seconds>.<hex HMAC-SHA256 of the first two parts>",
// signed with REGION_TOKEN_SECRET (a Vercel environment variable). The same
// secret is stored in the database as private.app_settings 'region_token_secret'.
import { createHmac } from 'node:crypto';

export function GET(request: Request): Response {
  const secret = process.env.REGION_TOKEN_SECRET;
  if (!secret) return Response.json({ error: 'Not configured' }, { status: 503 });
  const country = (request.headers.get('x-vercel-ip-country') ?? 'XX').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) || 'XX';
  const region = (request.headers.get('x-vercel-ip-country-region') ?? 'XX').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'XX';
  const payload = `${country}-${region}.${Math.floor(Date.now() / 1000)}`;
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return Response.json({ token: `${payload}.${signature}` }, { headers: { 'Cache-Control': 'no-store' } });
}
