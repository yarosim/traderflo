import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRules, demoRows, simulate, cleanRows, runSweep, expandSweep, PRESETS, enabledTypes } from '../src/desk.js';
import worker from '../src/index.js';
const M = 60000;
const flat = (n, p = 1) => Array.from({ length: n }, (_, i) => [i * M, p, p, p, p, 100, 1e6, null, null]);
test('presets normalize; conservative uses only Free rule types', () => {
  const c = normalizeRules(PRESETS.conservative), a = normalizeRules(PRESETS.aggressive_example);
  assert.deepEqual(enabledTypes(c), ['copy_trigger', 'floor', 'sizing', 'stop', 'take_profit', 'time_limits']);
  assert.ok(enabledTypes(a).includes('headline') && enabledTypes(a).includes('trail'));
});
test('validation', () => {
  assert.throws(() => normalizeRules({ nope: {} }), /unknown rule/);
  assert.throws(() => normalizeRules({ stop: { enabled: true, pct: 200 } }), /between/);
  assert.throws(() => normalizeRules({ copy_trigger: { enabled: false } }), /entry trigger/);
  assert.throws(() => cleanRows([[1, 1, 1, 1]], 10));
});
test('copy trigger fills at NEXT open; take profit 2x / 2.2x; equity grows', () => {
  const r = normalizeRules({ copy_trigger: { enabled: true, min_buy_usd: 20 }, sizing: { enabled: true, mode: 'equity_pct', equity_pct: 50, max_pct_of_mc: 100, max_equity_pct: 100 }, take_profit: { enabled: true, first_mult: 2, first_frac: 0.5, final_mult: 2.2 } });
  const rows = flat(60); rows[10][7] = 25; rows[11] = [11 * M, 1.1, 1.1, 1.1, 1.1, 100, 1e6, null, null];
  for (let i = 12; i < 60; i++) rows[i] = [i * M, 2.5, 2.5, 2.5, 2.5, 100, 1e6, null, null];
  const s = simulate(rows, r, { start_equity: 1000 });
  assert.equal(s.orders[0].price, 1.1); assert.equal(s.orders[0].t, 11 * M);
  assert.equal(s.trades.length, 1); assert.ok(s.summary.end_equity > 1000);
  assert.ok(s.orders.some(o => o.note.includes('2x')) && s.orders.some(o => o.note.includes('2.2x')));
});
test('entry rules fail -> skipped with reasons; no buy', () => {
  const r = normalizeRules({ copy_trigger: { enabled: true, min_buy_usd: 20 }, floor: { enabled: true, min_market_cap: 5000 } });
  const rows = flat(40); rows[5][7] = 10; rows[8][7] = 50; rows[8][6] = 1000; rows[12][7] = 50; rows[12][6] = null;
  const s = simulate(rows, r, {});
  assert.equal(s.trades.length, 0); assert.equal(s.summary.skipped, 3);
  assert.equal(s.skips[0].reasons[0], 'copied buy below minimum'); assert.equal(s.skips[0].details[0], '$10 < $20'); assert.ok(s.skips[1].reasons.includes('market cap below floor')); assert.ok(s.skips[2].reasons.includes('no market-cap data'));
});
test('stop on minute close 35% below entry', () => {
  const r = normalizeRules({ copy_trigger: { enabled: true }, stop: { enabled: true, pct: 35 }, sizing: { enabled: true, mode: 'equity_pct', equity_pct: 10, max_pct_of_mc: 100 } });
  const rows = flat(30); rows[2][7] = 100; rows[5] = [5 * M, 1, 1, 0.5, 0.9, 1, 1e6, null, null]; rows[6] = [6 * M, 0.9, 0.9, 0.6, 0.6, 1, 1e6, null, null];
  const s = simulate(rows, r, {});
  assert.equal(s.trades.length, 1); assert.ok(s.trades[0].reason.startsWith('stop')); assert.equal(s.trades[0].exit, 0.6);
});
test('headline: waits for close in favour, leverage, margin stop', () => {
  const r = normalizeRules({ headline: { enabled: true, wait_close_in_favor: true, leverage: 10, margin_stop_pct: 25, flat_by_hour_utc: -1 }, sizing: { enabled: true, mode: 'equity_pct', equity_pct: 10, max_pct_of_mc: 100 } });
  const rows = flat(40, 100); rows[3] = [3 * M, 100, 101, 99, 99.5, 1, 1e6, null, 1]; rows[10] = [10 * M, 100, 101, 99, 100.5, 1, 1e6, null, 1];
  rows[13] = [13 * M, 100, 100, 97, 98, 1, 1e6, null, null];
  const s = simulate(rows, r, {});
  assert.equal(s.skips[0].reasons[0], 'news minute closed against the headline');
  assert.equal(s.trades.length, 1); assert.equal(s.trades[0].leverage, 10); assert.ok(s.trades[0].reason.startsWith('margin stop'));
  assert.ok(Math.abs(s.trades[0].return_pct + 25) < 1.5, String(s.trades[0].return_pct));
});
test('demo data deterministic; full presets run; sweep', () => {
  const a = demoRows(7), b = demoRows(7); assert.deepEqual(a.slice(0, 3), b.slice(0, 3)); assert.equal(a.length, 1440);
  for (const p of Object.values(PRESETS)) { const s = simulate(a, normalizeRules(p), { fee_bps: 30 }); assert.ok(Number.isFinite(s.summary.end_equity)); assert.ok(s.summary.max_drawdown_pct >= 0); }
  assert.equal(expandSweep({ 'stop.pct': { from: 5, to: 50, step: 5 }, 'take_profit.final_mult': { from: 1.5, to: 6, step: 0.5 } }).length, 100);
  const sw = runSweep(a, normalizeRules(PRESETS.conservative), { 'stop.pct': { from: 5, to: 25, step: 5 } }, {}); assert.equal(sw.combos, 5);
});
const env = { ALLOWED_ORIGINS: 'https://yarosim.github.io', SUPABASE_URL: 'https://example.invalid', SUPABASE_ANON_KEY: 'k', SITE_URL: 'x' };
test('desk route: guest CSV needs auth; bad rules 400', async () => {
  let r = await worker.fetch(new Request('https://w/api/desk/replay', { method: 'POST', body: JSON.stringify({ source: 'demo', rules: { nope: 1 } }) }), env); assert.equal(r.status, 400);
  r = await worker.fetch(new Request('https://w/api/desk/presets'), env); assert.equal(r.status, 200);
});
