// TraderFlo Strategy Desk: paper-trading rule engine (pure functions, no I/O, no broker, no real orders).
// Bars: [time_ms, open, high, low, close, volume, market_cap|null, copy_buy_usd|null, headline(+1/-1)|null]
export const RULE_TYPES = ['copy_trigger', 'floor', 'sizing', 'stop', 'take_profit', 'trail', 'headline', 'time_limits'];

// [min, max, default] for numbers; arrays of allowed values for enums
const SPEC = {
  copy_trigger: { enabled: 'bool', min_buy_usd: [0, 1e9, 20] },
  floor: { enabled: 'bool', min_market_cap: [0, 1e13, 5000] },
  sizing: { enabled: 'bool', mode: ['risk_pct', 'equity_pct'], risk_pct: [0.01, 10, 1], equity_pct: [0.1, 100, 10], test_bet_pct: [0, 100, 0], max_pct_of_mc: [0.001, 100, 1], max_equity_pct: [0.1, 100, 25] },
  stop: { enabled: 'bool', pct: [0.1, 99, 10] },
  take_profit: { enabled: 'bool', first_mult: [1.01, 100, 1.2], first_frac: [0, 1, 0.5], final_mult: [1.01, 1000, 1.4] },
  trail: { enabled: 'bool', activate_pct: [0, 1000, 0], trail_pct: [0.1, 99, 20] },
  headline: { enabled: 'bool', wait_close_in_favor: 'bool', leverage: [1, 50, 2], margin_stop_pct: [1, 100, 25], trail_after_pct: [0, 10000, 40], trail_pct: [0.1, 1000, 15], max_hours: [0.02, 72, 3], flat_by_hour_utc: [-1, 23, 7] },
  time_limits: { enabled: 'bool', max_hours: [0.02, 720, 4] },
};
export const SWEEPABLE = Object.entries(SPEC).flatMap(([t, f]) => Object.entries(f).filter(([, v]) => Array.isArray(v) && typeof v[0] === 'number').map(([k]) => t + '.' + k));

export const PRESETS = {
  conservative: {
    copy_trigger: { enabled: true, min_buy_usd: 20 }, floor: { enabled: true, min_market_cap: 10000 },
    sizing: { enabled: true, mode: 'risk_pct', risk_pct: 1, test_bet_pct: 0, max_pct_of_mc: 0.5, max_equity_pct: 20 },
    stop: { enabled: true, pct: 10 }, take_profit: { enabled: true, first_mult: 1.2, first_frac: 0.5, final_mult: 1.4 },
    trail: { enabled: false, activate_pct: 5, trail_pct: 10 }, headline: { enabled: false, wait_close_in_favor: true, leverage: 1, margin_stop_pct: 10, trail_after_pct: 10, trail_pct: 5, max_hours: 3, flat_by_hour_utc: 7 },
    time_limits: { enabled: true, max_hours: 4 },
  },
  aggressive_example: {
    copy_trigger: { enabled: true, min_buy_usd: 20 }, floor: { enabled: true, min_market_cap: 5000 },
    sizing: { enabled: true, mode: 'equity_pct', equity_pct: 98, test_bet_pct: 5, max_pct_of_mc: 20, max_equity_pct: 98 },
    stop: { enabled: true, pct: 35 }, take_profit: { enabled: true, first_mult: 2, first_frac: 0.5, final_mult: 2.2 },
    trail: { enabled: true, activate_pct: 0, trail_pct: 20 },
    headline: { enabled: true, wait_close_in_favor: true, leverage: 20, margin_stop_pct: 25, trail_after_pct: 40, trail_pct: 15, max_hours: 3, flat_by_hour_utc: 7 },
    time_limits: { enabled: true, max_hours: 4 },
  },
};

export function normalizeRules(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('BAD_INPUT: rules must be an object');
  for (const k of Object.keys(input)) if (!SPEC[k]) throw new Error('BAD_INPUT: unknown rule type ' + k);
  const out = {};
  for (const [type, fields] of Object.entries(SPEC)) {
    const src = input[type] || {}; const r = {};
    for (const [k, spec] of Object.entries(fields)) {
      const v = src[k];
      if (spec === 'bool') r[k] = v === undefined ? (k === 'enabled' ? false : true) : Boolean(v);
      else if (typeof spec[0] === 'string') { r[k] = v === undefined ? spec[0] : String(v); if (!spec.includes(r[k])) throw new Error('BAD_INPUT: ' + type + '.' + k + ' must be one of ' + spec.join(', ')); }
      else { const x = v === undefined || v === null || v === '' ? spec[2] : Number(v); if (!Number.isFinite(x) || x < spec[0] || x > spec[1]) throw new Error('BAD_INPUT: ' + type + '.' + k + ' must be between ' + spec[0] + ' and ' + spec[1]); r[k] = x; }
    }
    out[type] = r;
  }
  if (out.take_profit.final_mult < out.take_profit.first_mult) throw new Error('BAD_INPUT: final take-profit must be at or above the first');
  if (!out.copy_trigger.enabled && !out.headline.enabled) throw new Error('BAD_INPUT: enable at least one entry trigger (copy trigger or headline)');
  return out;
}
export const enabledTypes = rules => RULE_TYPES.filter(t => rules[t] && rules[t].enabled);

export function cleanRows(raw, maxBars) {
  if (!Array.isArray(raw)) throw new Error('BAD_INPUT: rows must be an array');
  if (raw.length > maxBars) throw new Error('BAD_INPUT: too many bars');
  const rows = [];
  for (const r of raw) {
    if (!Array.isArray(r) || r.length < 5) throw new Error('BAD_INPUT: each row is [time, open, high, low, close, volume, market_cap, copy_buy_usd, headline]');
    const b = r.slice(0, 5).map(Number);
    if (!b.every(Number.isFinite) || b.slice(1).some(x => x <= 0) || b[2] < b[3]) throw new Error('BAD_INPUT: invalid OHLC values');
    const opt = i => (r[i] === null || r[i] === undefined || r[i] === '' || !Number.isFinite(Number(r[i]))) ? null : Number(r[i]);
    const news = opt(8);
    rows.push([...b, Math.max(0, opt(5) || 0), opt(6), opt(7), news === null ? null : Math.sign(news)]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  const u = rows.filter((b, i) => i === 0 || b[0] !== rows[i - 1][0]);
  if (u.length < 30) throw new Error('BAD_INPUT: at least 30 bars are needed');
  return u;
}

// Synthetic, clearly-labelled DEMO session: 1-minute bars of an invented token with invented copy-buy and headline events.
export function demoRows(seed = 1, n = 1440) {
  let s = (Math.abs(Math.floor(seed)) % 100000) + 12345;
  const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / 1.2; };
  const supply = 1e9, start = Date.UTC(2026, 0, 5, 0, 0); let p = 0.00002 + rnd() * 0.00006, regime = 0; const rows = [];
  for (let i = 0; i < n; i++) {
    if (rnd() < 0.01) regime = rnd() < 0.55 ? 1 : -1; if (rnd() < 0.02) regime = 0;
    const o = p, drift = regime * 0.004, vol = 0.012 + (regime ? 0.01 : 0);
    const c = Math.max(1e-9, o * Math.exp(drift + vol * gauss()));
    const h = Math.max(o, c) * (1 + Math.abs(gauss()) * vol * 0.6), l = Math.min(o, c) * (1 - Math.abs(gauss()) * vol * 0.6);
    const v = Math.round((2000 + 30000 * rnd()) * (regime ? 3 : 1));
    const copy = rnd() < 0.035 ? Math.round(5 + rnd() * rnd() * 600) : null;
    const news = rnd() < 0.004 ? (rnd() < 0.5 ? 1 : -1) : null;
    rows.push([start + i * 60000, o, h, l, c, v, c * supply, copy, news]); p = c;
  }
  return rows;
}

function hoursHeld(from, to) { return (to - from) / 3600000; }

export function simulate(rows, rules, opts = {}) {
  const fee = Math.min(Math.max(Number(opts.fee_bps) || 0, 0), 500) / 1e4, slip = Math.min(Math.max(Number(opts.slippage_bps) || 0, 0), 500) / 1e4;
  const start = Math.min(Math.max(Number(opts.start_equity) || 1000, 10), 1e9);
  let cash = start, pos = null, pending = null, peakEq = start, maxDD = 0, tradesN = 0, firstTrade = true;
  const agents = Object.fromEntries([...RULE_TYPES, 'logger'].map(t => [t, { checks: 0, pass: 0, fail: 0 }]));
  const orders = [], trades = [], skips = [], events = [], equity = [], skipCounts = {};
  const R = rules;
  const tally = (t, ok) => { const a = agents[t]; a.checks++; ok ? a.pass++ : a.fail++; return ok; };
  const mark = (price) => pos ? cash + pos.margin + pos.qty * (price - pos.entry) * pos.side : cash;
  function order(i, kind, side, qty, price, note) {
    const notional = qty * price, f = notional * fee; cash -= f;
    orders.push({ t: rows[i][0], kind, side: side > 0 ? 'buy' : 'sell', qty, price, notional, fee: f, note }); agents.logger.checks++; agents.logger.pass++;
  }
  function close(i, frac, price, reason) {
    const q = pos.qty * frac, pnl = q * (price - pos.entry) * pos.side, m = pos.margin * frac;
    cash += m + pnl; order(i, pos.kind, -pos.side, q, price, reason);
    pos.realized += pnl - q * price * fee; pos.qty -= q; pos.margin -= m;
    if (pos.qty <= pos.qty0 * 1e-9) {
      trades.push({ kind: pos.kind, side: pos.side > 0 ? 'long' : 'short', entry_time: pos.t0, entry: pos.entry, exit_time: rows[i][0], exit: price, leverage: pos.lev, pnl: pos.realized - pos.entryFee, return_pct: (pos.realized - pos.entryFee) / pos.margin0 * 100, reason, test_bet: pos.test });
      pos = null;
    }
  }
  function skip(i, trigger, reasons, extra) {
    const codes = reasons.map(r => r[0]), details = reasons.map(r => r[1]).filter(Boolean);
    skips.push({ t: rows[i][0], trigger, reasons: codes, details, ...extra }); for (const r of codes) skipCounts[r] = (skipCounts[r] || 0) + 1;
    events.push({ t: rows[i][0], i, trigger, status: 'blocked', reasons: codes, details, mc: rows[i][6], ...extra });
  }
  for (let i = 0; i < rows.length; i++) {
    const [t, o, h, l, c, , mc, copy, news] = rows[i];
    // 1) fill pending entry at this bar's open
    if (pending) {
      const pr = o * (1 + slip * pending.side), eq = cash;
      let margin = pending.margin(eq, pr);
      if (pending.capNotional) margin = Math.min(margin, pending.capNotional / pending.lev);
      margin = Math.min(margin, eq * 0.999);
      if (margin < 1) skip(i, pending.kind, [['size under $1', 'at fill']], {});
      else {
        const qty = margin * pending.lev / pr;
        pos = { kind: pending.kind, side: pending.side, lev: pending.lev, entry: pr, qty, qty0: qty, margin, margin0: margin, t0: t, peak: pr, trough: pr, peakRoe: 0, tp1: false, realized: 0, entryFee: 0, test: pending.test };
        cash -= margin; const before = cash; order(i, pending.kind, pending.side, qty, pr, pending.test ? 'test bet' : 'entry'); pos.entryFee = before - cash;
        tradesN++; firstTrade = false;
      }
      pending = null;
    }
    // 2) manage open position (stops first, conservative intrabar order)
    if (pos) {
      if (pos.kind === 'copy') {
        if (R.stop.enabled && tally('stop', !(c <= pos.entry * (1 - R.stop.pct / 100))) === false) close(i, 1, c, 'stop: minute closed ' + R.stop.pct + '% below entry');
        if (pos && R.take_profit.enabled) {
          const t1 = pos.entry * R.take_profit.first_mult, t2 = pos.entry * R.take_profit.final_mult;
          if (!pos.tp1 && h >= t1 && R.take_profit.first_frac > 0) { tally('take_profit', true); pos.tp1 = true; close(i, Math.min(1, R.take_profit.first_frac), t1, 'take profit ' + R.take_profit.first_mult + 'x'); }
          if (pos && h >= t2) { tally('take_profit', true); close(i, 1, t2, 'take profit ' + R.take_profit.final_mult + 'x'); }
        }
        if (pos && R.trail.enabled) {
          const active = pos.peak >= pos.entry * (1 + R.trail.activate_pct / 100) && pos.peak > pos.entry;
          const stopPx = pos.peak * (1 - R.trail.trail_pct / 100);
          if (active && l <= stopPx) { tally('trail', false); close(i, 1, Math.min(o, stopPx), 'trailing stop ' + R.trail.trail_pct + '%'); } else if (active) tally('trail', true);
        }
        if (pos && R.time_limits.enabled && hoursHeld(pos.t0, t) >= R.time_limits.max_hours) { tally('time_limits', false); close(i, 1, c, 'time limit ' + R.time_limits.max_hours + 'h'); }
        if (pos) pos.peak = Math.max(pos.peak, h);
      } else if (pos.kind === 'headline') {
        const H = R.headline, adverse = pos.side > 0 ? l : h, fav = pos.side > 0 ? h : l;
        const roe = px => (px - pos.entry) * pos.side / pos.entry * pos.lev * 100;
        const stopPx = pos.entry * (1 - pos.side * H.margin_stop_pct / 100 / pos.lev);
        if (roe(adverse) <= -H.margin_stop_pct) { tally('headline', false); close(i, 1, pos.side > 0 ? Math.min(o, stopPx) : Math.max(o, stopPx), 'margin stop -' + H.margin_stop_pct + '%'); }
        if (pos) {
          pos.peakRoe = Math.max(pos.peakRoe, roe(fav));
          if (pos.peakRoe >= H.trail_after_pct && roe(c) <= pos.peakRoe - H.trail_pct) { tally('headline', false); close(i, 1, c, 'headline trail ' + H.trail_pct + '% after +' + H.trail_after_pct + '%'); }
        }
        if (pos && hoursHeld(pos.t0, t) >= H.max_hours) close(i, 1, c, 'headline max ' + H.max_hours + 'h');
        if (pos && H.flat_by_hour_utc >= 0 && new Date(t).getUTCHours() === H.flat_by_hour_utc && new Date(pos.t0).getUTCHours() !== H.flat_by_hour_utc) close(i, 1, c, 'flat by ' + String(H.flat_by_hour_utc).padStart(2, '0') + ':00 UTC');
      }
    }
    // 3) triggers at this bar's close -> fill at next open
    const triggers = [];
    if (R.copy_trigger.enabled && copy !== null) triggers.push('copy');
    if (R.headline.enabled && news) triggers.push('headline');
    for (const trig of triggers) {
      const reasons = [], extra = trig === 'copy' ? { copy_buy_usd: copy } : { news: news > 0 ? 'bullish' : 'bearish' };
      if (trig === 'copy' && !tally('copy_trigger', copy >= R.copy_trigger.min_buy_usd)) reasons.push(['copied buy below minimum', '$' + Math.round(copy) + ' < $' + R.copy_trigger.min_buy_usd]);
      if (trig === 'headline' && R.headline.wait_close_in_favor && !tally('headline', (c - o) * news > 0)) reasons.push(['news minute closed against the headline', '']);
      if (R.floor.enabled && !tally('floor', mc !== null && mc >= R.floor.min_market_cap)) reasons.push(mc === null ? ['no market-cap data', ''] : ['market cap below floor', '$' + Math.round(mc) + ' < $' + R.floor.min_market_cap]);
      if (pos || pending) reasons.push(['already in a position', '']);
      if (i === rows.length - 1) reasons.push(['no next bar to fill', '']);
      if (trig === 'headline' && R.headline.flat_by_hour_utc >= 0 && new Date(t + 60000).getUTCHours() === R.headline.flat_by_hour_utc) reasons.push(['inside flat-by hour', '']);
      // sizing
      const S = R.sizing; const side = trig === 'copy' ? 1 : news; const lev = trig === 'copy' ? 1 : R.headline.leverage;
      const stopFrac = trig === 'copy' ? (R.stop.enabled ? R.stop.pct / 100 : 1) : R.headline.margin_stop_pct / 100 / lev;
      const test = S.enabled && S.test_bet_pct > 0 && firstTrade;
      const marginFn = (eq) => {
        if (!S.enabled) return eq * 0.1;
        if (test) return eq * S.test_bet_pct / 100;
        const capEq = eq * S.max_equity_pct / 100;
        if (S.mode === 'risk_pct') { const risk = eq * S.risk_pct / 100; return Math.min(capEq, trig === 'copy' ? risk / stopFrac : risk / (R.headline.margin_stop_pct / 100)); }
        return Math.min(capEq, eq * S.equity_pct / 100);
      };
      const capNotional = S.enabled && mc !== null ? mc * S.max_pct_of_mc / 100 : null;
      const sz = Math.min(marginFn(cash) * lev, capNotional === null ? Infinity : capNotional);
      if (S.enabled && !tally('sizing', sz >= 1)) reasons.push(['size under $1', 'market-cap or equity cap']);
      if (reasons.length) { skip(i, trig, reasons, extra); continue; }
      pending = { kind: trig, side, lev, margin: marginFn, capNotional, test };
      events.push({ t, i, trigger: trig, status: 'matched', reasons: [], mc, ...extra });
    }
    const eq = mark(c); peakEq = Math.max(peakEq, eq); maxDD = Math.max(maxDD, 1 - eq / peakEq); equity.push([t, eq]);
    if (eq <= 0.01) { if (pos) close(i, 1, c, 'equity exhausted'); break; }
  }
  if (pos) close(rows.length - 1, 1, rows[rows.length - 1][4], 'end of data');
  const endEq = cash; const wins = trades.filter(x => x.pnl > 0).length;
  const r2 = x => Math.round(x * 100) / 100;
  return {
    summary: { start_equity: start, end_equity: r2(endEq), return_pct: r2((endEq / start - 1) * 100), max_drawdown_pct: r2(maxDD * 100), trades: trades.length, winning_trades: wins, skipped: skips.length, orders: orders.length, fees_paid: r2(orders.reduce((a, x) => a + x.fee, 0)) },
    equity: down(equity, 500), trades: trades.slice(0, 500), orders: orders.slice(0, 1000), skips: skips.slice(0, 1000), skip_counts: skipCounts, events: events.slice(0, 1500), agents,
  };
}
function down(a, max) { if (a.length <= max) return a; const s = a.length / max, o = []; for (let i = 0; i < max; i++) o.push(a[Math.floor(i * s)]); o.push(a[a.length - 1]); return o; }

function setPath(obj, path, v) { const [t, k] = path.split('.'); const c = structuredClone(obj); c[t] = { ...c[t], [k]: v }; return c; }
export function expandSweep(sweep) {
  const keys = Object.keys(sweep || {});
  if (!keys.length || keys.length > 2) throw new Error('BAD_INPUT: a sweep varies one or two rule values');
  let combos = [{}];
  for (const k of keys) {
    if (!SWEEPABLE.includes(k)) throw new Error('BAD_INPUT: ' + k + ' cannot be swept');
    const { from, to, step } = sweep[k]; const f = +from, t = +to, s = +step;
    if (![f, t, s].every(Number.isFinite) || s <= 0 || t < f) throw new Error('BAD_INPUT: bad range for ' + k);
    const vals = []; for (let x = f; x <= t + 1e-9 && vals.length <= 101; x += s) vals.push(Math.round(x * 1e6) / 1e6);
    combos = combos.flatMap(c => vals.map(v => ({ ...c, [k]: v })));
  }
  return combos;
}
export function runSweep(rows, rules, sweep, opts) {
  const combos = expandSweep(sweep), out = [];
  for (const c of combos) {
    let r = rules; for (const [k, v] of Object.entries(c)) r = setPath(r, k, v);
    try { r = normalizeRules(r); } catch { continue; }
    const s = simulate(rows, r, opts).summary; out.push({ values: c, ...s });
  }
  out.sort((a, b) => b.return_pct - a.return_pct);
  return { combos: combos.length, tested: out.length, results: out.slice(0, 25) };
}
