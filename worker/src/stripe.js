// Stripe helpers for the Worker: webhook signature check (constant-time WebCrypto verify) and form encoding.
const enc = new TextEncoder();
function hexToBytes(hex) {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export async function verifyStripeSignature(payload, header, secret, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  const parts = header.split(',').map(s => s.trim().split('='));
  const t = Number((parts.find(p => p[0] === 't') || [])[1]);
  const sigs = parts.filter(p => p[0] === 'v1').map(p => p[1]);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowSec - t) > toleranceSec) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const s of sigs) {
    const bytes = hexToBytes(s); if (!bytes || bytes.length !== 32) continue;
    if (await crypto.subtle.verify('HMAC', key, bytes, enc.encode(t + '.' + payload))) return true;
  }
  return false;
}
export function formEncode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? prefix + '[' + k + ']' : k;
    if (typeof v === 'object') formEncode(v, key, out);
    else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return out.join('&');
}
export function billingMode(env) {
  const key = env.STRIPE_API_KEY || '';
  const prices = [env.PRICE_PRO_MONTHLY, env.PRICE_PRO_YEARLY, env.PRICE_ELITE_MONTHLY, env.PRICE_ELITE_YEARLY];
  if (!key || prices.some(p => !p || !/^price_/.test(p))) return 'coming_soon';
  if (/^(sk|rk)_test_/.test(key)) return 'test';
  if (/^(sk|rk)_live_/.test(key) && env.ALLOW_LIVE === 'true') return 'live';
  return 'coming_soon';
}
export function priceFor(env, tier, interval) {
  const m = { 'pro:month': env.PRICE_PRO_MONTHLY, 'pro:year': env.PRICE_PRO_YEARLY, 'elite:month': env.PRICE_ELITE_MONTHLY, 'elite:year': env.PRICE_ELITE_YEARLY };
  return m[tier + ':' + interval] || null;
}
export function tierForPrice(env, priceId) {
  if (!priceId) return null;
  if (priceId === env.PRICE_PRO_MONTHLY || priceId === env.PRICE_PRO_YEARLY) return 'pro';
  if (priceId === env.PRICE_ELITE_MONTHLY || priceId === env.PRICE_ELITE_YEARLY) return 'elite';
  return null;
}
