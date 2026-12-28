import { $, el, sb, say, friendly, getPlan, fmt, toCSV, parseCSV, downloadText, TIER_NAME } from './core.js';
import { COST_DEFAULTS, journalRoundTripCost, grossPnl } from './costs.js';
const COLS = ['market', 'symbol', 'side', 'quantity', 'multiplier', 'entry_price', 'stop_price', 'exit_price', 'fees', 'opened_at', 'closed_at', 'setup', 'notes'];
const msg = $('#j-msg'); let rows = [], plan, editing = null;
const num = v => (v === '' || v === null || v === undefined) ? null : Number(v);
const iso = v => v ? new Date(v).toISOString() : null;
const local = v => { if (!v) return ''; const d = new Date(v); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

async function load() {
  plan = await getPlan();
  $('#j-signed-out').classList.toggle('hidden', plan.signedIn); $('#j-app').classList.toggle('hidden', !plan.signedIn);
  if (!plan.signedIn) return;
  const { data, error } = await sb.from('journal_trades').select('*').order('opened_at', { ascending: false }).limit(5000);
  if (error) { say(msg, friendly(error), 'bad'); return; }
  rows = data; renderTable(); renderStats();
  const l = plan.limits;
  $('#j-usage').textContent = TIER_NAME[plan.tier] + ' plan: ' + (l && l.journal_trades_per_month ? l.journal_trades_per_month + ' new trades per month' : 'unlimited trades') + '. ' + rows.length + ' trades saved.';
}
function renderTable() {
  const tb = $('#j-rows');
  if (!rows.length) { tb.replaceChildren(el('tr', {}, el('td', { colspan: 10, class: 'muted' }, 'No trades yet. Log your first trade above.'))); return; }
  tb.replaceChildren(...rows.map(r => el('tr', {},
    el('td', {}, new Date(r.opened_at).toLocaleDateString()), el('td', {}, r.symbol), el('td', {}, r.market), el('td', {}, r.side),
    el('td', {}, fmt(r.quantity, 4)), el('td', {}, fmt(r.entry_price, 4)), el('td', {}, r.exit_price ? fmt(r.exit_price, 4) : 'open'),
    el('td', { class: r.pnl > 0 ? 'ok' : r.pnl < 0 ? 'bad' : '' }, r.pnl === null ? '–' : fmt(r.pnl)),
    el('td', {}, r.r_multiple === null ? '–' : fmt(r.r_multiple) + 'R'),
    el('td', {}, el('button', { class: 'btn small secondary', type: 'button', onclick: () => edit(r), 'aria-label': 'Edit ' + r.symbol + ' trade' }, 'Edit'), ' ',
      el('button', { class: 'btn small danger', type: 'button', 'aria-label': 'Delete ' + r.symbol + ' trade', onclick: async () => {
        if (!confirm('Delete this ' + r.symbol + ' trade?')) return;
        const { error } = await sb.from('journal_trades').delete().eq('id', r.id);
        if (error) say(msg, friendly(error), 'bad'); else { say(msg, 'Trade deleted.', 'ok'); load(); }
      } }, 'Delete')))));
}
function renderStats() {
  const closed = rows.filter(r => r.pnl !== null), wins = closed.filter(r => r.pnl > 0), losses = closed.filter(r => r.pnl < 0);
  const sum = a => a.reduce((s, r) => s + Number(r.pnl), 0);
  const gross = closed.reduce((s, r) => s + (grossPnl(r) || 0), 0);
  const drag = closed.reduce((s, r) => s + Number(r.fees || 0), 0);
  const stats = [['Gross P&L (closed)', fmt(gross)], ['Net P&L (closed)', fmt(sum(closed))], ['Total cost drag', fmt(drag)], ['Closed trades', closed.length],
    ['Win rate', closed.length ? fmt(wins.length / closed.length * 100, 1) + '%' : '–'],
    ['Average win', wins.length ? fmt(sum(wins) / wins.length) : '–'], ['Average loss', losses.length ? fmt(sum(losses) / losses.length) : '–'], ['Open trades', rows.length - closed.length]];
  $('#j-stats').replaceChildren(...stats.map(([k, v]) => el('div', { class: 'stat' }, el('b', {}, String(v)), el('span', {}, k))));
}
function fillCostEstimate() {
  const f = $('#j-form');
  const fees = journalRoundTripCost({
    entry: f.entry_price.value, exit: f.exit_price.value, quantity: f.quantity.value, multiplier: f.multiplier.value || 1,
    commissionPct: f.commission_pct.value, commissionFixed: f.commission_fixed.value, slippagePct: f.slippage_pct.value, extraFees: f.fees.value,
  });
  const box = $('#j-cost-preview');
  if (box) box.textContent = 'Estimated round-trip cost for this row: ' + fmt(fees) + '. This amount is stored in fees and subtracted from P&L.';
}
function edit(r) {
  editing = r.id; const f = $('#j-form');
  for (const c of COLS) { const i = f.elements[c]; if (!i) continue; i.value = (c === 'opened_at' || c === 'closed_at') ? local(r[c]) : (r[c] ?? ''); }
  if (f.commission_pct) { f.commission_pct.value = '0'; f.commission_fixed.value = '0'; f.slippage_pct.value = '0'; }
  $('#j-submit').textContent = 'Save changes'; $('#j-cancel').classList.remove('hidden'); f.scrollIntoView({ behavior: 'smooth' }); f.elements.symbol.focus();
}
function resetForm() {
  editing = null; $('#j-form').reset(); $('#j-submit').textContent = 'Add trade'; $('#j-cancel').classList.add('hidden');
  const f = $('#j-form');
  if (f.commission_pct) { f.commission_pct.value = String(COST_DEFAULTS.commissionPct); f.commission_fixed.value = String(COST_DEFAULTS.commissionFixed); f.slippage_pct.value = String(COST_DEFAULTS.slippagePct); }
  fillCostEstimate();
}
$('#j-cancel').addEventListener('click', resetForm);
$('#j-fill-costs')?.addEventListener('click', fillCostEstimate);
if ($('#j-commission-pct') && !$('#j-commission-pct').value) $('#j-commission-pct').value = String(COST_DEFAULTS.commissionPct);
$('#j-form').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  const rec = { market: f.market.value, symbol: f.symbol.value.trim().toUpperCase(), side: f.side.value, quantity: num(f.quantity.value), multiplier: num(f.multiplier.value) || 1,
    entry_price: num(f.entry_price.value), stop_price: num(f.stop_price.value), exit_price: num(f.exit_price.value),
    fees: journalRoundTripCost({ entry: f.entry_price.value, exit: f.exit_price.value, quantity: f.quantity.value, multiplier: f.multiplier.value || 1,
      commissionPct: f.commission_pct ? f.commission_pct.value : 0, commissionFixed: f.commission_fixed ? f.commission_fixed.value : 0,
      slippagePct: f.slippage_pct ? f.slippage_pct.value : 0, extraFees: num(f.fees.value) || 0 }),
    opened_at: iso(f.opened_at.value) || new Date().toISOString(), closed_at: iso(f.closed_at.value), setup: f.setup.value.trim() || null, notes: f.notes.value.trim() || null };
  if (rec.exit_price && !rec.closed_at) rec.closed_at = new Date().toISOString();
  const q = editing ? sb.from('journal_trades').update(rec).eq('id', editing) : sb.from('journal_trades').insert(rec);
  const { error } = await q;
  if (error) say(msg, friendly(error), 'bad'); else { say(msg, editing ? 'Trade updated.' : 'Trade added.', 'ok'); resetForm(); load(); }
});
$('#j-export').addEventListener('click', () => downloadText('traderflo-journal.csv', toCSV(rows, ['id', ...COLS, 'pnl', 'r_multiple'])));
$('#j-import').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  if (file.size > 1_000_000) { say(msg, 'CSV must be under 1 MB.', 'bad'); return; }
  const data = parseCSV(await file.text()); const head = data.shift().map(h => h.trim().toLowerCase());
  const recs = data.map(r => { const o = {}; head.forEach((h, i) => { if (COLS.includes(h) && r[i] !== undefined && r[i].trim() !== '') o[h] = r[i].trim(); }); return o; })
    .filter(o => o.symbol && o.side && o.quantity && o.entry_price)
    .map(o => ({ ...o, symbol: o.symbol.toUpperCase(), side: o.side.toLowerCase(), market: (o.market || 'stock').toLowerCase(), opened_at: o.opened_at ? iso(o.opened_at) : new Date().toISOString(), closed_at: o.closed_at ? iso(o.closed_at) : null }));
  if (!recs.length) { say(msg, 'No valid rows found. Columns needed: symbol, side, quantity, entry_price (plus optional ' + COLS.join(', ') + ').', 'bad'); return; }
  const { error } = await sb.from('journal_trades').insert(recs);
  e.target.value = '';
  if (error) say(msg, 'Import stopped: ' + friendly(error), 'bad'); else { say(msg, recs.length + ' trades imported.', 'ok'); load(); }
});
$('#j-adv').addEventListener('click', async () => {
  const box = $('#j-adv-out'); box.replaceChildren(el('p', { class: 'muted' }, 'Loading…'));
  const { data, error } = await sb.rpc('journal_advanced_stats');
  if (error) { box.replaceChildren(el('p', { class: 'warn' }, friendly(error) + ' '), el('a', { href: '../pricing/' }, 'See plans')); return; }
  const cards = [['Expectancy per trade', fmt(data.expectancy)], ['Profit factor', fmt(data.profit_factor)], ['Average R', data.avg_r === null ? '–' : fmt(data.avg_r) + 'R'], ['Max drawdown', fmt(data.max_drawdown)]];
  const tbl = (title, list, keyName) => el('div', {}, el('h3', {}, title), el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Results table' }, el('table', {},
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, keyName), el('th', { scope: 'col' }, 'Trades'), el('th', { scope: 'col' }, 'Win rate'), el('th', { scope: 'col' }, 'P&L'))),
    el('tbody', {}, ...list.map(x => el('tr', {}, el('td', {}, keyName === 'Weekday' ? ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][x.key] : String(x.key)), el('td', {}, x.trades), el('td', {}, fmt(x.win_rate, 1) + '%'), el('td', {}, fmt(x.pnl))))))));
  box.replaceChildren(el('div', { class: 'grid g4' }, ...cards.map(([k, v]) => el('div', { class: 'stat' }, el('b', {}, v), el('span', {}, k)))),
    el('div', { class: 'grid g3' }, tbl('By setup', data.by_setup, 'Setup'), tbl('By symbol', data.by_symbol, 'Symbol'), tbl('By weekday', data.by_weekday, 'Weekday')));
});
load();
