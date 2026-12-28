import { $, fmt } from './ui.js';
const f = $('#calc'), out = $('#calc-out'), mk = $('#c-market');
function show() {
  const m = mk.value;
  document.querySelectorAll('[data-for]').forEach(n => n.classList.toggle('hidden', !n.dataset.for.split(' ').includes(m)));
}
mk.addEventListener('change', () => { show(); compute(); });
const down = (x, dp = 0) => Math.floor(x * 10 ** dp + 1e-9) / 10 ** dp; // tolerate float noise like 0.19999999
const num = id => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : NaN; };
function compute() {
  const m = mk.value, bal = num('#c-balance'), riskPct = num('#c-risk'), entry = num('#c-entry'), stop = num('#c-stop'), target = num('#c-target');
  const costPct = Math.max(0, num('#c-costs') || 0);
  const lines = [];
  if (!(bal > 0) || !(riskPct > 0) || !(entry > 0) || !(stop > 0)) { out.replaceChildren(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'Enter balance, risk %, entry and stop to see your size.' })); return; }
  if (riskPct > 100) { out.textContent = 'Risk % must be 100 or less.'; return; }
  const riskAmt = bal * riskPct / 100, dist = Math.abs(entry - stop), side = stop < entry ? 'long' : 'short';
  if (dist === 0) { out.textContent = 'Stop must differ from entry.'; return; }
  // Optional round-trip fees + slippage, as a percent of entry notional. 0 leaves the old stop-only size.
  const costFrac = costPct / 100;
  let size, unit, value, stopPerUnit, costPerUnit;
  if (m === 'stock' || m === 'crypto') {
    stopPerUnit = dist; costPerUnit = entry * costFrac;
    size = riskAmt / (stopPerUnit + costPerUnit);
    if (m === 'stock') size = down(size);
    else { const dp = Math.max(0, Math.min(8, parseInt($('#c-decimals').value || '4', 10))); size = down(size, dp); }
    unit = m === 'stock' ? 'shares' : 'coins'; value = size * entry;
  } else if (m === 'forex') {
    const pip = num('#c-pip') || 0.0001, lot = num('#c-lot') || 100000, conv = num('#c-conv') || 1;
    const pips = Math.round(dist / pip * 1e6) / 1e6, pipValueLot = pip * lot * conv;
    stopPerUnit = pips * pipValueLot; costPerUnit = lot * entry * conv * costFrac;
    size = down(riskAmt / (stopPerUnit + costPerUnit), 2); unit = 'lots';
    value = size * lot * entry * conv;
    lines.push(['Stop distance', fmt(pips, 1) + ' pips'], ['Pip value per lot', fmt(pipValueLot) + ' (account currency)']);
  } else {
    const pv = num('#c-pointvalue');
    if (!(pv > 0)) { out.textContent = 'Enter the contract point value (for example 50 for ES).'; return; }
    stopPerUnit = dist * pv; costPerUnit = entry * pv * costFrac;
    size = down(riskAmt / (stopPerUnit + costPerUnit)); unit = 'contracts'; value = size * entry * pv;
  }
  const stopRisk = size * stopPerUnit, costCash = size * costPerUnit, actualRisk = stopRisk + costCash;
  lines.unshift(
    ['Direction', side === 'long' ? 'Long (stop below entry)' : 'Short (stop above entry)'],
    ['Max risk', fmt(riskAmt) + ' (' + fmt(riskPct) + '% of balance)'],
    ['Position size', fmt(size, m === 'crypto' ? 4 : m === 'forex' ? 2 : 0) + ' ' + unit],
    ['Stop loss before costs', fmt(stopRisk)],
    ['Round-trip fees + slippage', fmt(costCash)],
    ['Actual risk at stop, with costs', fmt(actualRisk)],
    ['Break-even move', fmt(costPct) + '%'],
    ['Position value', fmt(value)],
  );
  if (target > 0) {
    const reward = Math.abs(target - entry), wrong = side === 'long' ? target <= entry : target >= entry;
    let rewardCash;
    if (m === 'forex') {
      const pip = num('#c-pip') || 0.0001, lot = num('#c-lot') || 100000, conv = num('#c-conv') || 1;
      rewardCash = size * (Math.round(reward / pip * 1e6) / 1e6) * pip * lot * conv;
    } else if (m === 'futures') rewardCash = size * reward * (num('#c-pointvalue') || 0);
    else rewardCash = size * reward;
    lines.push(['Reward : risk', wrong ? 'Target is on the wrong side of entry' : fmt(reward / dist) + ' : 1']);
    if (!wrong) lines.push(['Profit at target, after costs', fmt(rewardCash - costCash)]);
  }
  const lev = num('#c-leverage'); if (lev > 0) lines.push(['Margin needed at ' + fmt(lev, 0) + 'x', fmt(value / lev)]);
  if (size <= 0) lines.push(['Note', 'Your risk budget is smaller than one ' + unit.replace(/s$/, '') + '. Widen risk or tighten the stop.']);
  const dl = document.createElement('div'); dl.className = 'grid g2';
  for (const [k, v] of lines) { const d = document.createElement('div'); d.className = 'stat'; const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = k; d.append(b, s); dl.append(d); }
  out.replaceChildren(dl);
}
f.addEventListener('input', compute); f.addEventListener('submit', e => { e.preventDefault(); compute(); });
show(); compute();
