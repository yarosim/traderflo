import test from 'node:test';
import assert from 'node:assert/strict';
import { sma, ema, rsi, runBacktest, cleanBars, expandSweep, validateParams } from '../src/backtest.js';
import { verifyStripeSignature, billingMode, tierForPrice, formEncode } from '../src/stripe.js';
import worker from '../src/index.js';

const day = 86400000;
const mk = (closes) => closes.map((c, i) => [i * day, c, c * 1.01, c * 0.99, c]);

test('sma/ema/rsi basics', () => {
  assert.deepEqual(sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
  assert.equal(ema([1, 2, 3], 3)[2], 2);
  const r = rsi([1, 2, 3, 4, 5, 6], 3); assert.equal(r[5], 100);
});
test('uptrend: sma cross is long and makes money; no lookahead (fills next open)', () => {
  const closes = Array.from({ length: 120 }, (_, i) => 100 + i);
  const r = runBacktest({ strategy: 'sma_cross', params: { fast: 5, slow: 20 }, bars: cleanBars(mk(closes), 1000), fee_bps: 0 });
  assert.ok(r.total_return_pct > 0); assert.equal(r.trades, 1); assert.ok(r.trade_list[0].entry_time === 20 * day);
});
test('fees reduce return', () => {
  const closes = Array.from({ length: 200 }, (_, i) => 100 + 10 * Math.sin(i / 5));
  const a = runBacktest({ strategy: 'sma_cross', params: { fast: 3, slow: 10 }, bars: mk(closes), fee_bps: 0 });
  const b = runBacktest({ strategy: 'sma_cross', params: { fast: 3, slow: 10 }, bars: mk(closes), fee_bps: 50 });
  assert.ok(b.total_return_pct < a.total_return_pct);
});
test('known cost example: 1% commission per side and 0.5% slippage reduce a one-trade uptrend', () => {
  // Example bars only: a straight climb so SMA 5/20 takes one long and holds it.
  const closes = Array.from({ length: 80 }, (_, i) => 100 + i);
  const bars = cleanBars(mk(closes), 1000);
  const gross = runBacktest({ strategy: 'sma_cross', params: { fast: 5, slow: 20 }, bars, commission_pct: 0, slippage_pct: 0, commission_fixed: 0 });
  const net = runBacktest({ strategy: 'sma_cross', params: { fast: 5, slow: 20 }, bars, commission_pct: 1, slippage_pct: 0.5, commission_fixed: 0, start_equity: 10000 });
  assert.equal(gross.trades, 1);
  assert.equal(net.trades, 1);
  assert.equal(gross.gross_return_pct, gross.net_return_pct);
  assert.ok(net.net_return_pct < net.gross_return_pct);
  assert.ok(net.cost_drag_pct > 0);
  // Entry fill is the next open after the signal, marked up by 0.5% slippage.
  const rawOpen = bars.find(b => b[0] === net.trade_list[0].entry_time)[1];
  assert.ok(Math.abs(net.trade_list[0].entry_price - rawOpen * 1.005) < 1e-6);
});
test('fixed commission uses start equity and still reports trade count', () => {
  const closes = Array.from({ length: 80 }, (_, i) => 100 + i);
  const bars = cleanBars(mk(closes), 1000);
  const a = runBacktest({ strategy: 'sma_cross', params: { fast: 5, slow: 20 }, bars, commission_pct: 0, slippage_pct: 0, commission_fixed: 0, start_equity: 10000 });
  const b = runBacktest({ strategy: 'sma_cross', params: { fast: 5, slow: 20 }, bars, commission_pct: 0, slippage_pct: 0, commission_fixed: 10, start_equity: 10000 });
  assert.equal(b.trades, 1);
  assert.ok(b.net_return_pct < a.net_return_pct);
});
test('all strategies run', () => {
  const closes = Array.from({ length: 300 }, (_, i) => 100 + 10 * Math.sin(i / 7) + i * 0.1);
  for (const s of ['sma_cross', 'ema_cross', 'rsi_reversion', 'donchian_breakout']) {
    const r = runBacktest({ strategy: s, params: {}, bars: mk(closes), fee_bps: 10 });
    assert.ok(Number.isFinite(r.total_return_pct)); assert.ok(r.max_drawdown_pct >= 0);
  }
});
test('input validation', () => {
  assert.throws(() => cleanBars([[1, 2, 3]], 10));
  assert.throws(() => cleanBars(mk(Array(50).fill(1)), 10), /too many/);
  assert.throws(() => cleanBars(mk(Array(10).fill(1)), 100), /30 bars/);
  assert.throws(() => validateParams('sma_cross', { fast: 50, slow: 10 }));
  assert.throws(() => validateParams('nope', {}));
  assert.equal(expandSweep('sma_cross', { fast: { from: 5, to: 50, step: 5 }, slow: { from: 20, to: 200, step: 20 } }).length, 100);
  const sw = runBacktest({ strategy: 'sma_cross', params: {}, bars: mk(Array.from({ length: 300 }, (_, i) => 100 + i)), sweep: { fast: { from: 5, to: 15, step: 5 } } });
  assert.equal(sw.sweep, true); assert.equal(sw.combos, 3);
});
async function sign(secret, t, payload) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(t + '.' + payload)));
  return [...s].map(b => b.toString(16).padStart(2, '0')).join('');
}
test('stripe signature: valid, tampered, stale, garbage', async () => {
  const sec = 'whsec_' + 'x'.repeat(24), t = Math.floor(Date.now() / 1000), p = '{"a":1}';
  const v1 = await sign(sec, t, p);
  assert.equal(await verifyStripeSignature(p, 't=' + t + ',v1=' + v1, sec), true);
  assert.equal(await verifyStripeSignature(p + ' ', 't=' + t + ',v1=' + v1, sec), false);
  assert.equal(await verifyStripeSignature(p, 't=' + (t - 1000) + ',v1=' + (await sign(sec, t - 1000, p)), sec), false);
  assert.equal(await verifyStripeSignature(p, 'garbage', sec), false);
  assert.equal(await verifyStripeSignature(p, 't=' + t + ',v1=zz', sec), false);
});
test('billing mode fails closed', () => {
  const prices = { PRICE_PRO_MONTHLY: 'price_a', PRICE_PRO_YEARLY: 'price_b', PRICE_ELITE_MONTHLY: 'price_c', PRICE_ELITE_YEARLY: 'price_d' };
  assert.equal(billingMode({}), 'coming_soon');
  assert.equal(billingMode({ STRIPE_API_KEY: 'sk_test_x' }), 'coming_soon');
  assert.equal(billingMode({ STRIPE_API_KEY: 'sk_test_x', ...prices }), 'test');
  assert.equal(billingMode({ STRIPE_API_KEY: 'rk_live_x', ...prices }), 'coming_soon');
  assert.equal(billingMode({ STRIPE_API_KEY: 'rk_live_x', ...prices, ALLOW_LIVE: 'true' }), 'live');
  assert.equal(tierForPrice(prices, 'price_c'), 'elite'); assert.equal(tierForPrice(prices, 'price_z'), null);
  assert.equal(formEncode({ a: { 0: { b: 1 } }, c: undefined }), 'a%5B0%5D%5Bb%5D=1');
});
const env = { ALLOWED_ORIGINS: 'https://yarosim.github.io', SUPABASE_URL: 'https://example.invalid', SUPABASE_ANON_KEY: 'k', SITE_URL: 'https://yarosim.github.io/traderflo/' };
test('worker routes: health, CORS, auth required, coming soon, webhook not configured', async () => {
  let r = await worker.fetch(new Request('https://w/health', { headers: { origin: 'https://yarosim.github.io' } }), env);
  assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), 'https://yarosim.github.io');
  assert.equal((await r.json()).billing, 'coming_soon');
  r = await worker.fetch(new Request('https://w/health', { headers: { origin: 'https://evil.example' } }), env);
  assert.equal(r.headers.get('access-control-allow-origin'), null);
  r = await worker.fetch(new Request('https://w/api/backtest', { method: 'POST', body: '{}' }), env); assert.equal(r.status, 401);
  r = await worker.fetch(new Request('https://w/api/checkout', { method: 'POST', body: '{}' }), env); assert.equal(r.status, 503);
  r = await worker.fetch(new Request('https://w/api/stripe/webhook', { method: 'POST', body: '{}' }), env); assert.equal(r.status, 503);
  r = await worker.fetch(new Request('https://w/nope'), env); assert.equal(r.status, 404);
});
test('webhook rejects bad signature when configured', async () => {
  const e2 = { ...env, STRIPE_WEBHOOK_SECRET: 'whsec_' + 'y'.repeat(24), STRIPE_API_KEY: 'sk_test_x', BILLING_RPC_SECRET: 'z'.repeat(40) };
  const r = await worker.fetch(new Request('https://w/api/stripe/webhook', { method: 'POST', body: '{}', headers: { 'stripe-signature': 't=1,v1=00' } }), e2);
  assert.equal(r.status, 400);
});
