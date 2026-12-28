import { $, el, say, friendly, api, getPlan, parseCSV, fmt, toCSV, downloadText, TIER_NAME } from './core.js';
const msg = $('#bt-msg'); let bars = null, demo = false, last = null;
const PARAMS = { sma_cross: [['fast', 'Fast SMA length', 20], ['slow', 'Slow SMA length', 50]], ema_cross: [['fast', 'Fast EMA length', 12], ['slow', 'Slow EMA length', 26]],
  rsi_reversion: [['period', 'RSI length', 14], ['lower', 'Buy when RSI is below', 30], ['upper', 'Sell when RSI is above', 70]], donchian_breakout: [['entry', 'Breakout lookback (bars)', 20], ['exit', 'Exit lookback (bars)', 10]] };
function renderParams() {
  const s = $('#bt-strategy').value, box = $('#bt-params'), sw = $('#bt-sweep-fields');
  box.replaceChildren(...PARAMS[s].map(([k, label, d]) => el('div', {}, el('label', { for: 'p-' + k }, label), el('input', { id: 'p-' + k, type: 'number', min: 1, step: 1, value: d, inputmode: 'numeric' }))));
  const [a, b] = PARAMS[s];
  sw.replaceChildren(...[a, b].filter(Boolean).flatMap(([k, label, d]) => [
    el('div', {}, el('label', { for: 'sw-' + k + '-from' }, label + ' from'), el('input', { id: 'sw-' + k + '-from', type: 'number', value: Math.max(2, Math.round(d / 2)) })),
    el('div', {}, el('label', { for: 'sw-' + k + '-to' }, 'to'), el('input', { id: 'sw-' + k + '-to', type: 'number', value: d * 2 })),
    el('div', {}, el('label', { for: 'sw-' + k + '-step' }, 'step'), el('input', { id: 'sw-' + k + '-step', type: 'number', value: Math.max(1, Math.round(d / 4)) }))]));
}
$('#bt-strategy').addEventListener('change', renderParams); renderParams();
$('#bt-sweep').addEventListener('change', e => $('#bt-sweep-fields').classList.toggle('hidden', !e.target.checked));

function parseTime(v) {
  const s = String(v).trim(); if (/^\d{9,10}$/.test(s)) return Number(s) * 1000; if (/^\d{12,13}$/.test(s)) return Number(s);
  const t = Date.parse(s); return Number.isFinite(t) ? t : NaN;
}
function loadCSV(text) {
  const rows = parseCSV(text); if (rows.length < 2) throw new Error('The file has no data rows.');
  const head = rows[0].map(h => h.trim().toLowerCase().replace(/[^a-z]/g, ''));
  const idx = n => head.findIndex(h => n.includes(h));
  const it = idx(['date', 'time', 'datetime', 'timestamp', 'opentime']), io = idx(['open', 'o']), ih = idx(['high', 'h']), il = idx(['low', 'l']), ic = idx(['close', 'c', 'adjclose', 'price']);
  if ([it, io, ih, il, ic].some(i => i < 0)) throw new Error('Need columns named date (or time), open, high, low and close.');
  const out = [];
  for (const r of rows.slice(1)) { const b = [parseTime(r[it]), +r[io], +r[ih], +r[il], +r[ic]]; if (b.every(Number.isFinite) && b.slice(1).every(x => x > 0)) out.push(b); }
  out.sort((a, b) => a[0] - b[0]); if (out.length < 30) throw new Error('Found ' + out.length + ' valid rows; at least 30 are needed.');
  return out;
}
function setBars(b, isDemo, label) {
  bars = b; demo = isDemo;
  $('#bt-data-info').textContent = (isDemo ? 'DEMO DATA (synthetic random prices, not a real market): ' : label + ': ') + b.length + ' bars from ' + new Date(b[0][0]).toISOString().slice(0, 10) + ' to ' + new Date(b[b.length - 1][0]).toISOString().slice(0, 10) + '.';
}
$('#bt-file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 3_000_000) { say(msg, 'CSV must be under 3 MB.', 'bad'); return; }
  try { setBars(loadCSV(await f.text()), false, f.name); say(msg, 'Data loaded.', 'ok'); } catch (err) { say(msg, err.message, 'bad'); }
});
$('#bt-paste-load').addEventListener('click', () => { try { setBars(loadCSV($('#bt-paste').value), false, 'Pasted data'); say(msg, 'Data loaded.', 'ok'); } catch (err) { say(msg, err.message, 'bad'); } });
$('#bt-demo').addEventListener('click', () => {
  let seed = 42, p = 100; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const start = Date.UTC(2023, 0, 2), out = [];
  for (let i = 0; i < 750; i++) { const o = p; const ch = (rnd() - 0.48) * 0.04; const c = Math.max(1, o * (1 + ch)); const h = Math.max(o, c) * (1 + rnd() * 0.01), l = Math.min(o, c) * (1 - rnd() * 0.01); out.push([start + i * 86400000, +o.toFixed(4), +h.toFixed(4), +l.toFixed(4), +c.toFixed(4)]); p = c; }
  setBars(out, true); say(msg, 'Synthetic demo data loaded. Use it to learn the tool, not to judge a strategy.', 'warn');
});

function svgChart(series, labels) {
  const W = 800, H = 260, P = 30, all = series.flatMap(s => s.pts.map(p => p[1])), t0 = series[0].pts[0][0], t1 = series[0].pts[series[0].pts.length - 1][0];
  const lo = Math.min(...all), hi = Math.max(...all), x = t => P + (t - t0) / (t1 - t0 || 1) * (W - 2 * P), y = v => H - P - (v - lo) / (hi - lo || 1) * (H - 2 * P);
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', labels);
  const colors = ['#5cc8ff', '#ffd166'];
  series.forEach((s, i) => { const pl = document.createElementNS(ns, 'polyline'); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', colors[i]); pl.setAttribute('stroke-width', '2'); pl.setAttribute('points', s.pts.map(p => x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join(' ')); svg.append(pl); });
  for (const [v, yy] of [[hi, P], [lo, H - P]]) { const t = document.createElementNS(ns, 'text'); t.setAttribute('x', 2); t.setAttribute('y', yy); t.setAttribute('fill', '#aab7ca'); t.setAttribute('font-size', '12'); t.textContent = fmt((v - 1) * 100, 0) + '%'; svg.append(t); }
  return svg;
}
function render(r) {
  const out = $('#bt-out');
  if (r.sweep) {
    out.replaceChildren(el('p', { class: 'warn' }, 'Tested ' + r.tested + ' of ' + r.combos + ' combinations. The best past combination is often curve-fit and may not repeat. Check it on data it was not tuned on.'),
      el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Results table' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Parameters', 'Net %', 'Gross %', 'Cost drag %', 'Max drawdown %', 'Trades', 'Win rate %', 'Profit factor'].map(h => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, ...r.results.map(x => el('tr', {}, el('td', {}, Object.entries(x.params).map(([k, v]) => k + '=' + v).join(', ')), el('td', {}, fmt(x.total_return_pct)), el('td', {}, fmt(x.gross_return_pct)), el('td', {}, fmt(x.cost_drag_pct)), el('td', {}, fmt(x.max_drawdown_pct)), el('td', {}, x.trades), el('td', {}, fmt(x.win_rate_pct, 1)), el('td', {}, fmt(x.profit_factor))))))));
    return;
  }
  const b0 = bars[1][1], bh = r.equity.map(([t]) => { const b = bars.find(z => z[0] >= t) || bars[bars.length - 1]; return [t, b[4] / b0]; });
  const cards = [
    ['Gross return', fmt(r.gross_return_pct ?? r.total_return_pct) + '%'],
    ['Net return', fmt(r.net_return_pct ?? r.total_return_pct) + '%'],
    ['Cost drag', fmt(r.cost_drag_pct ?? 0) + '%'],
    ['Trades', r.trades],
    ['Buy and hold', fmt(r.buy_hold_return_pct) + '%'], ['Max drawdown', fmt(r.max_drawdown_pct) + '%'], ['CAGR', r.cagr_pct === null ? '–' : fmt(r.cagr_pct) + '%'],
    ['Winning trades', r.win_rate_pct === null ? '–' : fmt(r.win_rate_pct, 1) + '%'], ['Profit factor', fmt(r.profit_factor)], ['Time in market', fmt(r.exposure_pct, 1) + '%']];
  out.replaceChildren(
    demo ? el('p', { class: 'warn' }, 'These results use synthetic demo data, not real prices.') : '',
    el('p', { class: 'muted' }, 'Gross ignores commission and slippage. Net subtracts the costs you entered. Cost drag is gross minus net, in percentage points. Simulated, not financial advice.'),
    el('div', { class: 'grid g4' }, ...cards.map(([k, v]) => el('div', { class: 'stat' }, el('b', {}, String(v)), el('span', {}, k)))),
    el('h3', {}, 'Equity curve'), el('p', { class: 'muted' }, 'Blue: strategy. Yellow: buy and hold. Starting value = 0%.'),
    el('div', { class: 'card chart' }, svgChart([{ pts: r.equity }, { pts: bh }], 'Equity curve of the strategy compared with buy and hold')),
    el('h3', {}, 'Trades'), el('button', { class: 'btn small secondary', type: 'button', onclick: () => downloadText('traderflo-backtest-trades.csv', toCSV(r.trade_list.map(t => ({ ...t, entry_time: new Date(t.entry_time).toISOString(), exit_time: new Date(t.exit_time).toISOString() })), ['entry_time', 'entry_price', 'exit_time', 'exit_price', 'return_pct', 'open'])) }, 'Download trades CSV'),
    el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Results table' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Entry', 'Entry price', 'Exit', 'Exit price', 'Return %'].map(h => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, ...r.trade_list.slice(-100).reverse().map(t => el('tr', {}, el('td', {}, new Date(t.entry_time).toISOString().slice(0, 10)), el('td', {}, fmt(t.entry_price, 4)), el('td', {}, (t.open ? 'open · ' : '') + new Date(t.exit_time).toISOString().slice(0, 10)), el('td', {}, fmt(t.exit_price, 4)), el('td', { class: t.return_pct > 0 ? 'ok' : 'bad' }, fmt(t.return_pct))))))));
}
$('#bt-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!bars) { say(msg, 'Load a CSV or the demo data first.', 'bad'); return; }
  const strategy = $('#bt-strategy').value, params = {};
  for (const [k] of PARAMS[strategy]) params[k] = Number($('#p-' + k).value);
  const commissionPct = Number($('#bt-commission').value);
  const body = { strategy, params, bars, commission_pct: Number.isFinite(commissionPct) ? commissionPct : 0, fee_bps: (Number.isFinite(commissionPct) ? commissionPct : 0) * 100,
    commission_fixed: Number($('#bt-fixed').value) || 0, slippage_pct: Number($('#bt-slip').value) || 0, start_equity: Number($('#bt-equity').value) || 10000 };
  if ($('#bt-sweep').checked) { body.sweep = {}; for (const [k] of PARAMS[strategy].slice(0, 2)) body.sweep[k] = { from: +$('#sw-' + k + '-from').value, to: +$('#sw-' + k + '-to').value, step: +$('#sw-' + k + '-step').value }; }
  say(msg, 'Running…'); $('#bt-run').disabled = true;
  try { last = await api('/api/backtest', body); render(last); say(msg, 'Done. ' + (last.plan ? last.plan.remaining + ' backtests left in the last 24 hours on your plan.' : ''), 'ok'); }
  catch (err) { say(msg, friendly(err) + (err.status === 403 ? ' See Pricing for plan limits.' : ''), 'bad'); }
  finally { $('#bt-run').disabled = false; }
});
getPlan().then(p => {
  $('#bt-signed-out').classList.toggle('hidden', p.signedIn);
  if (p.limits) $('#bt-plan').textContent = TIER_NAME[p.tier] + ' plan: ' + p.limits.backtests_per_day + ' backtests per 24 hours, up to ' + p.limits.backtest_max_bars.toLocaleString() + ' bars, strategies: ' + p.limits.strategies.map(s => s.replace(/_/g, ' ')).join(', ') + (p.limits.sweep_max_combos ? ', sweeps up to ' + p.limits.sweep_max_combos + ' combinations.' : '. Parameter sweeps: Elite.');
});
