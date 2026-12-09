// TraderFlo backtest engine (pure functions, no I/O). Long-only, signals at bar close, fills at the next bar's open.
export const STRATEGIES = {
  sma_cross: { label: 'SMA crossover', params: { fast: [2, 400, 20], slow: [3, 1000, 50] } },
  ema_cross: { label: 'EMA crossover', params: { fast: [2, 400, 12], slow: [3, 1000, 26] } },
  rsi_reversion: { label: 'RSI mean reversion', params: { period: [2, 100, 14], lower: [1, 50, 30], upper: [50, 99, 70] } },
  donchian_breakout: { label: 'Donchian breakout', params: { entry: [2, 400, 20], exit: [2, 400, 10] } },
};

export function sma(v, n) {
  const out = new Array(v.length).fill(null); let s = 0;
  for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) out[i] = s / n; }
  return out;
}
export function ema(v, n) {
  const out = new Array(v.length).fill(null); const k = 2 / (n + 1); let e = null, s = 0;
  for (let i = 0; i < v.length; i++) {
    if (i < n) { s += v[i]; if (i === n - 1) { e = s / n; out[i] = e; } continue; }
    e = v[i] * k + e * (1 - k); out[i] = e;
  }
  return out;
}
export function rsi(v, n) {
  const out = new Array(v.length).fill(null); let g = 0, l = 0;
  for (let i = 1; i < v.length; i++) {
    const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } continue; }
    g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

export function validateParams(strategy, params) {
  const def = STRATEGIES[strategy]; if (!def) throw new Error('BAD_INPUT: unknown strategy');
  const p = {};
  for (const [k, [min, max, dflt]] of Object.entries(def.params)) {
    const x = params && params[k] !== undefined ? Number(params[k]) : dflt;
    if (!Number.isFinite(x) || x < min || x > max) throw new Error('BAD_INPUT: ' + k + ' must be between ' + min + ' and ' + max);
    p[k] = Math.round(x);
  }
  if ((strategy === 'sma_cross' || strategy === 'ema_cross') && p.fast >= p.slow) throw new Error('BAD_INPUT: fast must be smaller than slow');
  if (strategy === 'rsi_reversion' && p.lower >= p.upper) throw new Error('BAD_INPUT: lower must be below upper');
  return p;
}

// target position (0 or 1) decided at the close of each bar
export function positions(strategy, p, bars) {
  const c = bars.map(b => b[4]), n = bars.length, pos = new Array(n).fill(0);
  if (strategy === 'sma_cross' || strategy === 'ema_cross') {
    const f = strategy === 'sma_cross' ? sma(c, p.fast) : ema(c, p.fast);
    const s = strategy === 'sma_cross' ? sma(c, p.slow) : ema(c, p.slow);
    for (let i = 0; i < n; i++) pos[i] = f[i] !== null && s[i] !== null && f[i] > s[i] ? 1 : 0;
  } else if (strategy === 'rsi_reversion') {
    const r = rsi(c, p.period); let cur = 0;
    for (let i = 0; i < n; i++) { if (r[i] !== null) { if (!cur && r[i] < p.lower) cur = 1; else if (cur && r[i] > p.upper) cur = 0; } pos[i] = cur; }
  } else if (strategy === 'donchian_breakout') {
    let cur = 0;
    for (let i = 0; i < n; i++) {
      if (!cur && i >= p.entry) { let hi = -Infinity; for (let j = i - p.entry; j < i; j++) hi = Math.max(hi, bars[j][2]); if (c[i] > hi) cur = 1; }
      else if (cur && i >= p.exit) { let lo = Infinity; for (let j = i - p.exit; j < i; j++) lo = Math.min(lo, bars[j][3]); if (c[i] < lo) cur = 0; }
      pos[i] = cur;
    }
  }
  return pos;
}

export function simulate(bars, pos, feeBps) {
  const fee = Math.max(0, Math.min(Number(feeBps) || 0, 500)) / 10000;
  const n = bars.length; let eq = 1, cur = 0, inMkt = 0, peak = 1, maxDD = 0;
  const equity = new Array(n).fill(1), trades = []; let open = null;
  for (let i = 1; i < n; i++) {
    const [t, o, , , cl] = bars[i]; const prevC = bars[i - 1][4];
    if (cur) eq *= o / prevC;
    const want = pos[i - 1];
    if (want !== cur) {
      eq *= 1 - fee;
      if (want) open = { entry_time: t, entry_price: o, eq_in: eq };
      else if (open) { trades.push({ ...open, exit_time: t, exit_price: o, return_pct: (eq / open.eq_in - 1) * 100 }); open = null; }
      cur = want;
    }
    if (cur) { eq *= cl / o; inMkt++; }
    equity[i] = eq; peak = Math.max(peak, eq); maxDD = Math.max(maxDD, 1 - eq / peak);
  }
  if (open) trades.push({ ...open, exit_time: bars[n - 1][0], exit_price: bars[n - 1][4], return_pct: (eq / open.eq_in - 1) * 100, open: true });
  for (const tr of trades) delete tr.eq_in;
  const wins = trades.filter(x => x.return_pct > 0), losses = trades.filter(x => x.return_pct <= 0);
  const gw = wins.reduce((a, x) => a + x.return_pct, 0), gl = Math.abs(losses.reduce((a, x) => a + x.return_pct, 0));
  const spanDays = (bars[n - 1][0] - bars[0][0]) / 86400000;
  const r2 = x => Math.round(x * 100) / 100;
  return {
    total_return_pct: r2((eq - 1) * 100),
    buy_hold_return_pct: r2((bars[n - 1][4] / bars[1][1] - 1) * 100),
    cagr_pct: spanDays >= 30 && eq > 0 ? r2((Math.pow(eq, 365.25 / spanDays) - 1) * 100) : null,
    max_drawdown_pct: r2(maxDD * 100),
    trades: trades.length,
    win_rate_pct: trades.length ? r2(wins.length / trades.length * 100) : null,
    profit_factor: gl > 0 ? r2(gw / gl) : null,
    exposure_pct: r2(inMkt / (n - 1) * 100),
    equity: downsample(bars.map((b, i) => [b[0], Math.round(equity[i] * 10000) / 10000]), 400),
    trade_list: trades.slice(-300).map(x => ({ ...x, return_pct: r2(x.return_pct) })),
  };
}

function downsample(arr, max) {
  if (arr.length <= max) return arr;
  const step = arr.length / max, out = [];
  for (let i = 0; i < max; i++) out.push(arr[Math.floor(i * step)]);
  out.push(arr[arr.length - 1]); return out;
}

export function cleanBars(raw, maxBars) {
  if (!Array.isArray(raw)) throw new Error('BAD_INPUT: bars must be an array');
  if (raw.length > maxBars) throw new Error('BAD_INPUT: too many bars');
  const bars = [];
  for (const r of raw) {
    if (!Array.isArray(r) || r.length < 5) throw new Error('BAD_INPUT: each bar is [time, open, high, low, close]');
    const b = r.slice(0, 5).map(Number);
    if (!b.every(Number.isFinite) || b.slice(1).some(x => x <= 0) || b[2] < b[3]) throw new Error('BAD_INPUT: invalid bar values');
    bars.push(b);
  }
  bars.sort((a, b) => a[0] - b[0]);
  const uniq = bars.filter((b, i) => i === 0 || b[0] !== bars[i - 1][0]);
  if (uniq.length < 30) throw new Error('BAD_INPUT: at least 30 bars are needed');
  return uniq;
}

export function expandSweep(strategy, sweep) {
  const def = STRATEGIES[strategy]; const keys = Object.keys(sweep || {});
  if (!keys.length || keys.length > 2) throw new Error('BAD_INPUT: a sweep varies one or two parameters');
  const axes = keys.map(k => {
    if (!def.params[k]) throw new Error('BAD_INPUT: unknown parameter ' + k);
    const { from, to, step } = sweep[k]; const f = Number(from), t = Number(to), s = Number(step);
    if (![f, t, s].every(Number.isFinite) || s <= 0 || t < f) throw new Error('BAD_INPUT: bad range for ' + k);
    const vals = []; for (let x = f; x <= t + 1e-9 && vals.length <= 100; x += s) vals.push(Math.round(x));
    return [k, [...new Set(vals)]];
  });
  let combos = [{}];
  for (const [k, vals] of axes) combos = combos.flatMap(c => vals.map(v => ({ ...c, [k]: v })));
  return combos;
}

export function runBacktest({ strategy, params, bars, fee_bps, sweep }) {
  if (sweep) {
    const combos = expandSweep(strategy, sweep); const rows = [];
    for (const c of combos) {
      let p; try { p = validateParams(strategy, { ...params, ...c }); } catch { continue; }
      const r = simulate(bars, positions(strategy, p, bars), fee_bps);
      rows.push({ params: p, total_return_pct: r.total_return_pct, max_drawdown_pct: r.max_drawdown_pct, trades: r.trades, win_rate_pct: r.win_rate_pct, profit_factor: r.profit_factor });
    }
    rows.sort((a, b) => b.total_return_pct - a.total_return_pct);
    return { sweep: true, combos: combos.length, tested: rows.length, results: rows.slice(0, 25) };
  }
  const p = validateParams(strategy, params);
  return { sweep: false, params: p, ...simulate(bars, positions(strategy, p, bars), fee_bps) };
}
