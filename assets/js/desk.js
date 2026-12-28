import { $, el, fmt, say, friendly, getPlan, api, sb, parseCSV, downloadText, toCSV, TIER_NAME } from './core.js';

// Strategy Desk: rule builder + paper replay. Everything is simulated; nothing is sent to a broker.
const AGENTS = [
  ['copy_trigger', 'TRIGGER', 'Copy-buy trigger'], ['floor', 'FLOOR', 'Market-cap floor'], ['sizing', 'SIZER', 'Position sizing'],
  ['stop', 'STOP', 'Stop loss'], ['take_profit', 'PROFIT', 'Take profit'], ['trail', 'TRAIL', 'Trailing stop'],
  ['headline', 'NEWS', 'Headline filter'], ['time_limits', 'CLOCK', 'Time limits'], ['logger', 'LOGGER', 'Paper order log'],
];
const FIELDS = {
  copy_trigger: { title: 'Copy-buy trigger', help: 'Enter when the tracked wallet in your data (column copy_buy_usd) buys at least this much.', f: [['min_buy_usd', 'Minimum copied buy (USD)', 1]] },
  floor: { title: 'Market-cap floor', help: 'Skip any entry while market cap (column market_cap) is below this.', f: [['min_market_cap', 'Minimum market cap (USD)', 100]] },
  sizing: { title: 'Position sizing', help: 'Risk % sizes from your stop distance. A test bet is a small first entry.', f: [['mode', 'Mode', ['risk_pct', 'equity_pct']], ['risk_pct', 'Risk per trade (% of equity)', 0.1], ['equity_pct', 'Equity per trade (%) in equity mode', 1], ['test_bet_pct', 'First test bet (% of equity, 0 = off)', 1], ['max_pct_of_mc', 'Max position (% of market cap)', 0.01], ['max_equity_pct', 'Max position (% of equity)', 1]] },
  stop: { title: 'Stop loss', help: 'Close if a bar closes this far below entry.', f: [['pct', 'Stop distance (%)', 0.5]] },
  take_profit: { title: 'Take profit', help: 'Sell part at the first multiple of entry, the rest at the final multiple.', f: [['first_mult', 'First target (x entry)', 0.05], ['first_frac', 'Fraction sold at first target (0–1)', 0.05], ['final_mult', 'Final target (x entry)', 0.05]] },
  trail: { title: 'Trailing stop', help: 'After price rises by the activation %, exit if it falls this far from its peak.', f: [['activate_pct', 'Activate after gain (%)', 1], ['trail_pct', 'Trail distance from peak (%)', 0.5]] },
  headline: { title: 'Headline / news filter', help: 'Trade a +1 / -1 event in column headline, long or short, with simulated leverage.', f: [['wait_close_in_favor', 'Only if the news bar closes in the headline’s direction', 'bool'], ['leverage', 'Simulated leverage (x)', 1], ['margin_stop_pct', 'Margin stop (% of margin)', 1], ['trail_after_pct', 'Start trailing after (% return on margin)', 1], ['trail_pct', 'Trail distance (% return on margin)', 1], ['max_hours', 'Max hold (hours)', 0.25], ['flat_by_hour_utc', 'Be flat by hour (UTC, -1 = off)', 1]] },
  time_limits: { title: 'Time limit', help: 'Close any copy-trigger position held longer than this.', f: [['max_hours', 'Max hold (hours)', 0.25]] },
};
const TYPES = Object.keys(FIELDS);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let plan = null, presets = null, saved = [], rows = null, rowsSource = 'demo', csvName = '', last = null, anim = null, activeTab = 'price';
const msg = $('#d-msg');

function proOnly(t) { return plan && plan.limits && !(plan.limits.desk_rule_types || []).includes(t); }

// ---------- rule builder ----------
function buildCards() {
  const box = $('#d-rules'); box.replaceChildren();
  for (const t of TYPES) {
    const F = FIELDS[t]; const id = 'r-' + t;
    const card = el('fieldset', { class: 'card rule', id: id + '-card' },
      el('legend', {}, el('input', { type: 'checkbox', id: id + '-enabled', 'data-type': t, 'data-field': 'enabled' }), el('label', { for: id + '-enabled', class: 'inline' }, F.title), ' ', el('span', { class: 'badge tier-tag', id: id + '-tier' }, '')),
      el('p', { class: 'muted small' }, F.help));
    for (const [k, label, step] of F.f) {
      const fid = id + '-' + k;
      if (step === 'bool') card.append(el('p', {}, el('input', { type: 'checkbox', id: fid, 'data-type': t, 'data-field': k }), el('label', { for: fid, class: 'inline' }, label)));
      else if (Array.isArray(step)) card.append(el('div', {}, el('label', { for: fid }, label), el('select', { id: fid, 'data-type': t, 'data-field': k }, ...step.map(v => el('option', { value: v }, v === 'risk_pct' ? 'Risk % from stop' : 'Fixed % of equity')))));
      else card.append(el('div', {}, el('label', { for: fid }, label), el('input', { type: 'number', step: 'any', inputmode: 'decimal', id: fid, 'data-type': t, 'data-field': k })));
    }
    box.append(card);
  }
  box.addEventListener('change', markTiers);
}
function readRules() {
  const r = {};
  for (const t of TYPES) { r[t] = {}; for (const n of document.querySelectorAll('[data-type="' + t + '"]')) r[t][n.dataset.field] = n.type === 'checkbox' ? n.checked : (n.tagName === 'SELECT' ? n.value : (n.value === '' ? undefined : Number(n.value))); }
  return r;
}
function fillRules(r) {
  for (const t of TYPES) for (const n of document.querySelectorAll('[data-type="' + t + '"]')) { const v = r[t] ? r[t][n.dataset.field] : undefined; if (n.type === 'checkbox') n.checked = !!v; else n.value = v === undefined ? '' : v; }
  markTiers();
}
function markTiers() {
  for (const t of TYPES) {
    const tag = $('#r-' + t + '-tier'), on = $('#r-' + t + '-enabled').checked;
    tag.textContent = proOnly(t) ? 'Pro and Elite' : (on ? 'On' : 'Off');
    $('#r-' + t + '-card').classList.toggle('off', !on);
  }
}

// ---------- presets, ack ----------
function applyPreset(name) {
  if (!presets) return;
  if (name === 'aggressive_example') {
    if (!$('#d-ack').checked) { say(msg, 'Tick the risk acknowledgment first to load the aggressive example.', 'bad'); $('#d-ack').focus(); return; }
  }
  fillRules(structuredClone(presets[name])); $('#d-preset').value = name;
  $('#d-name').value = name === 'conservative' ? 'Conservative (1% risk)' : 'Aggressive example (high risk)';
  say(msg, name === 'conservative' ? 'Loaded the conservative preset: 1% risk per trade, 10% stop, 4-hour time limit.' : 'Loaded the aggressive example. It is an illustration of how fast losses can compound, not a plan to follow.', name === 'conservative' ? 'ok' : 'warn');
}

// ---------- saved rule sets ----------
async function loadSaved() {
  const list = $('#d-saved'); list.replaceChildren();
  if (!plan.signedIn) { list.append(el('li', { class: 'muted' }, 'Sign in to save rule sets (Free: 1, Pro: 10, Elite: unlimited).')); renderCompare(); return; }
  const { data, error } = await sb.from('rule_sets').select('id,name,preset,rules,risk_ack,updated_at').order('updated_at', { ascending: false });
  if (error) { list.append(el('li', { class: 'bad' }, friendly(error))); return; }
  saved = data || [];
  const max = plan.limits.rule_sets_max;
  $('#d-saved-usage').textContent = saved.length + ' of ' + (max === null || max === undefined ? 'unlimited' : max) + ' saved rule sets on your ' + TIER_NAME[plan.tier] + ' plan.';
  if (!saved.length) list.append(el('li', { class: 'muted' }, 'No saved rule sets yet.'));
  for (const s of saved) list.append(el('li', {}, el('strong', {}, s.name), ' ', el('span', { class: 'badge' }, s.preset === 'custom' ? 'custom' : s.preset.replace('_', ' ')), ' ',
    el('button', { class: 'btn small secondary', type: 'button', onclick: () => { fillRules(s.rules); $('#d-name').value = s.name; $('#d-preset').value = s.preset; $('#d-ack').checked = s.risk_ack; say(msg, 'Loaded "' + s.name + '".', 'ok'); } }, 'Load'), ' ',
    el('button', { class: 'btn small secondary', type: 'button', 'aria-label': 'Delete rule set ' + s.name, onclick: async () => { if (!confirm('Delete the rule set "' + s.name + '"?')) return; const { error } = await sb.from('rule_sets').delete().eq('id', s.id); say(msg, error ? friendly(error) : 'Deleted.', error ? 'bad' : 'ok'); loadSaved(); } }, 'Delete')));
  renderCompare();
}
async function saveSet() {
  if (!plan.signedIn) { say(msg, 'Create a free account or sign in to save rule sets.', 'bad'); return; }
  const name = $('#d-name').value.trim(); if (!name) { say(msg, 'Give the rule set a name.', 'bad'); $('#d-name').focus(); return; }
  const preset = $('#d-preset').value || 'custom', risk_ack = $('#d-ack').checked;
  if (preset === 'aggressive_example' && !risk_ack) { say(msg, 'Tick the risk acknowledgment to save the aggressive example.', 'bad'); return; }
  const existing = saved.find(s => s.name === name);
  const row = { name, preset, rules: readRules(), risk_ack };
  const { error } = existing ? await sb.from('rule_sets').update(row).eq('id', existing.id) : await sb.from('rule_sets').insert(row);
  say(msg, error ? friendly(error) : (existing ? 'Updated "' + name + '".' : 'Saved "' + name + '".'), error ? 'bad' : 'ok');
  loadSaved();
}

// ---------- Elite: compare + sweep ----------
function renderCompare() {
  const box = $('#d-compare-list'); box.replaceChildren();
  const elite = plan.limits && plan.limits.desk_compare_max > 1;
  $('#d-elite').classList.toggle('locked', !elite);
  $('#d-elite-note').textContent = elite ? 'Compare up to ' + plan.limits.desk_compare_max + ' saved rule sets, or sweep up to ' + plan.limits.desk_sweep_max + ' combinations of one or two rule values.' : 'Multi-strategy comparison and parameter sweeps are part of Elite. The server enforces this for every plan.';
  for (const s of saved) { const id = 'cmp-' + s.id; box.append(el('p', {}, el('input', { type: 'checkbox', id, value: s.id }), el('label', { for: id, class: 'inline' }, s.name))); }
  if (!saved.length) box.append(el('p', { class: 'muted' }, 'Save rule sets first, then tick the ones to compare.'));
}

// ---------- data ----------
function parseUpload(text) {
  const t = parseCSV(text); if (t.length < 2) throw new Error('The CSV needs a header row and data rows.');
  const head = t[0].map(h => h.trim().toLowerCase());
  const col = names => head.findIndex(h => names.includes(h));
  const ci = { t: col(['time', 'timestamp', 'date', 'datetime']), o: col(['open']), h: col(['high']), l: col(['low']), c: col(['close']), v: col(['volume']), mc: col(['market_cap', 'marketcap', 'mc']), cp: col(['copy_buy_usd', 'copy_buy']), n: col(['headline', 'news']) };
  if ([ci.t, ci.o, ci.h, ci.l, ci.c].some(x => x < 0)) throw new Error('Columns needed: time, open, high, low, close (optional: volume, market_cap, copy_buy_usd, headline).');
  const out = [];
  for (const r of t.slice(1)) {
    const raw = r[ci.t].trim(); let ms = Number(raw); if (!Number.isFinite(ms)) ms = Date.parse(raw); else if (ms < 1e11) ms *= 1000;
    if (!Number.isFinite(ms)) continue;
    const g = i => i < 0 || r[i] === undefined || r[i].trim() === '' ? null : Number(r[i]);
    out.push([ms, g(ci.o), g(ci.h), g(ci.l), g(ci.c), g(ci.v), g(ci.mc), g(ci.cp), g(ci.n)]);
  }
  return out;
}
async function onFile(e) {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 2_800_000) { say(msg, 'That file is over 2.8 MB. Trim it and try again.', 'bad'); return; }
  try { rows = parseUpload(await f.text()); rowsSource = 'csv'; csvName = f.name; $('#d-source').value = 'csv'; $('#d-data-info').textContent = 'Loaded ' + rows.length.toLocaleString() + ' bars from ' + f.name + '. Your file is sent only to run the replay and is not stored.'; }
  catch (err) { say(msg, friendly(err), 'bad'); }
}

// ---------- run ----------
async function run(kind) {
  stopAnim();
  const source = $('#d-source').value;
  const body = { source, start_equity: Number($('#d-equity').value) || 1000, fee_bps: Number($('#d-fee').value) || 0, slippage_bps: Number($('#d-slip').value) || 0 };
  if (source === 'demo') body.seed = Number($('#d-seed').value) || 1;
  else { if (!rows || rowsSource !== 'csv') { say(msg, 'Upload a CSV first, or switch to the DEMO session.', 'bad'); return; } body.rows = rows; }
  if (kind === 'compare') {
    const ids = [...document.querySelectorAll('#d-compare-list input:checked')].map(x => x.value);
    if (ids.length < 2) { say(msg, 'Tick at least two saved rule sets to compare.', 'bad'); return; }
    body.rule_sets = saved.filter(s => ids.includes(s.id)).map(s => ({ name: s.name, rules: s.rules }));
  } else {
    body.name = $('#d-name').value.trim() || 'Rule set'; body.rules = readRules();
    if ($('#d-preset').value === 'aggressive_example' && !$('#d-ack').checked) { say(msg, 'Tick the risk acknowledgment to replay the aggressive example.', 'bad'); return; }
    if (kind === 'sweep') {
      const sw = {};
      for (const k of ['1', '2']) { const p = $('#sw-param' + k).value; if (p) sw[p] = { from: $('#sw-from' + k).value, to: $('#sw-to' + k).value, step: $('#sw-step' + k).value }; }
      if (!Object.keys(sw).length) { say(msg, 'Choose a rule value to sweep.', 'bad'); return; }
      body.sweep = sw;
    }
  }
  const btns = document.querySelectorAll('.d-run'); btns.forEach(b => b.disabled = true);
  say(msg, 'Running the paper replay…');
  try {
    const out = await api('/api/desk/replay', body);
    if (out.rows) rows = out.rows, rowsSource = 'demo';
    const left = out.plan && out.plan.remaining !== null && out.plan.remaining !== undefined ? ' Replays left today: ' + out.plan.remaining + '.' : '';
    if (out.sweep) { renderSweep(out.sweep); say(msg, 'Sweep finished: ' + out.sweep.tested + ' of ' + out.sweep.combos + ' combinations ran.' + left, 'ok'); return; }
    renderCompareTable(out.results);
    last = { ...out.results[0], demo: out.demo, bars: out.bars };
    $('#d-src-label').textContent = out.demo ? 'DEMO data (synthetic, invented token)' : 'Your CSV: ' + csvName;
    say(msg, 'Replay finished on ' + out.bars.toLocaleString() + ' bars. Simulated results only.' + left, 'ok');
    play();
  } catch (e) {
    say(msg, e.code === 'TIER_REQUIRED' || e.code === 'TIER_LIMIT' ? friendly(e) + ' See Pricing.' : e.code === 'AUTH_REQUIRED' ? friendly(e) : friendly(e), 'bad');
  } finally { btns.forEach(b => b.disabled = false); }
}

// ---------- playback ----------
function stopAnim() { if (anim) cancelAnimationFrame(anim); anim = null; }
function play() {
  const r = last; const t0 = rows[0][0], t1 = rows[rows.length - 1][0];
  const dur = reduced || $('#d-instant').checked ? 0 : 9000; const start = performance.now();
  clearTables();
  let shownEv = 0, shownOrd = 0;
  const step = (now) => {
    const k = dur ? Math.min(1, (now - start) / dur) : 1; const tNow = t0 + (t1 - t0) * k;
    while (shownEv < r.events.length && r.events[shownEv].t <= tNow) addEvent(r.events[shownEv++], k < 1);
    while (shownOrd < r.orders.length && r.orders[shownOrd].t <= tNow) addOrder(r.orders[shownOrd++], k < 1);
    const eqPts = r.equity.filter(p => p[0] <= tNow); const eqNow = eqPts.length ? eqPts[eqPts.length - 1][1] : r.summary.start_equity;
    const closed = r.trades.filter(x => x.exit_time <= tNow);
    const openTrade = r.trades.find(x => x.entry_time <= tNow && x.exit_time > tNow);
    setNum('#k-equity', eqNow, '$'); setNum('#k-ret', (eqNow / r.summary.start_equity - 1) * 100, '', '%');
    setNum('#k-realized', closed.reduce((a, x) => a + x.pnl, 0), '$'); setNum('#k-trades', closed.length, '', '', 0);
    setNum('#k-skipped', r.events.slice(0, shownEv).filter(e => e.status === 'blocked').length, '', '', 0);
    $('#k-pos').textContent = openTrade ? (openTrade.side + ' ' + openTrade.kind + (openTrade.leverage > 1 ? ' ' + openTrade.leverage + 'x' : '') + ' since ' + hm(openTrade.entry_time)) : 'Flat';
    const nx = rows.findIndex(x => x[0] > tNow); const bar = nx === -1 ? rows[rows.length - 1] : rows[Math.max(0, nx - 1)];
    $('#k-clock').textContent = new Date(bar[0]).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    agentsAt(r, k);
    drawMain(tNow); drawEquity(eqPts.length ? eqPts : [[t0, r.summary.start_equity]]); drawPnl(closed);
    ticker(r, bar, closed.length);
    if (k < 1) anim = requestAnimationFrame(step); else finish(r);
  };
  anim = requestAnimationFrame(step);
}
function finish(r) {
  anim = null; const s = r.summary;
  for (const id of ['#k-equity', '#k-ret', '#k-realized']) { const n = $(id); n.classList.toggle('up', s.return_pct > 0); n.classList.toggle('down', s.return_pct < 0); }
  for (const id of ['#k-trades', '#k-skipped']) $(id).classList.remove('up', 'down');
  $('#k-dd').textContent = fmt(s.max_drawdown_pct) + '%';
  $('#d-summary').replaceChildren(...[['Start equity', '$' + fmt(s.start_equity)], ['End equity', '$' + fmt(s.end_equity)], ['Return', fmt(s.return_pct) + '%'], ['Max drawdown', fmt(s.max_drawdown_pct) + '%'], ['Closed trades', s.trades], ['Winning trades', s.winning_trades], ['Skipped entries', s.skipped], ['Fees paid', '$' + fmt(s.fees_paid)]].map(([a, b]) => el('div', { class: 'stat' }, el('b', {}, String(b)), el('span', {}, a))));
  const sk = $('#d-skipcounts'); sk.replaceChildren(...Object.entries(r.skip_counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => el('li', {}, k + ': ' + v)));
  const tb = $('#d-trades'); tb.replaceChildren(...r.trades.map(x => el('tr', {}, el('td', {}, hm(x.entry_time)), el('td', {}, x.kind + (x.test_bet ? ' (test bet)' : '')), el('td', {}, x.side + (x.leverage > 1 ? ' ' + x.leverage + 'x' : '')), el('td', {}, px(x.entry)), el('td', {}, px(x.exit)), el('td', { class: x.pnl >= 0 ? 'ok' : 'bad' }, '$' + fmt(x.pnl)), el('td', {}, fmt(x.return_pct) + '%'), el('td', {}, x.reason))));
  if (!r.trades.length) tb.append(el('tr', {}, el('td', { colspan: 8, class: 'muted' }, 'No trades: every entry was skipped. See the Blocked tab for reasons.')));
  $('#d-export').disabled = false;
}
const hm = t => new Date(t).toISOString().slice(5, 16).replace('T', ' ');
const px = v => v >= 1 ? fmt(v, 2) : Number(v).toPrecision(4);
const tweens = {};
function setNum(sel, v, pre = '', post = '', d = 2) {
  const n = $(sel); const from = tweens[sel] === undefined ? v : tweens[sel]; tweens[sel] = v;
  if (reduced || from === v) { n.textContent = pre + fmt(v, d) + post; return; }
  const s = performance.now(); const go = (now) => { const k = Math.min(1, (now - s) / 250); n.textContent = pre + fmt(from + (v - from) * k, d) + post; if (k < 1) requestAnimationFrame(go); };
  requestAnimationFrame(go);
  if (!/trades|skipped/.test(sel)) { n.classList.toggle('up', v > from); n.classList.toggle('down', v < from); }
}
function clearTables() {
  for (const id of ['#d-scan', '#d-blocked', '#d-orders']) $(id).replaceChildren();
  for (const k in tweens) delete tweens[k];
  $('#d-match').className = 'match idle'; $('#d-match').textContent = 'WAITING'; $('#d-context').textContent = 'No trigger yet.';
}
function pct(i, back) { const j = Math.max(0, i - back); return (rows[i][4] / rows[j][4] - 1) * 100; }
function addEvent(e, live) {
  const i = e.i, matched = e.status === 'matched';
  const tr = el('tr', { class: live && !reduced ? 'flash ' + (matched ? 'g' : 'r') : '' }, el('td', {}, hm(e.t)), el('td', {}, e.trigger === 'copy' ? 'Copy buy $' + fmt(e.copy_buy_usd, 0) : 'Headline ' + e.news), el('td', {}, e.mc ? '$' + fmt(e.mc, 0) : '–'), el('td', {}, fmt(pct(i, 5)) + '%'), el('td', {}, fmt(pct(i, 60)) + '%'), el('td', {}, el('span', { class: 'pill ' + (matched ? 'g' : 'r') }, matched ? 'MATCHED' : 'BLOCKED')));
  $('#d-scan').prepend(tr); trim('#d-scan');
  if (!matched) { $('#d-blocked').prepend(el('tr', {}, el('td', {}, hm(e.t)), el('td', {}, e.trigger), el('td', {}, e.reasons.join('; ')), el('td', {}, (e.details || []).join('; ') || '–'))); trim('#d-blocked'); }
  const m = $('#d-match');
  m.className = 'match ' + (matched ? 'on' : 'off'); m.textContent = matched ? 'MATCHING' : 'BLOCKED';
  $('#d-context').textContent = (matched ? 'All entry rules passed for a ' : 'Entry skipped for a ') + (e.trigger === 'copy' ? 'copied buy of $' + fmt(e.copy_buy_usd, 0) : e.news + ' headline') + ' at ' + hm(e.t) + ' UTC' + (e.mc ? ', market cap $' + fmt(e.mc, 0) : '') + (matched ? '. Paper order fills at the next bar’s open.' : '. Reasons: ' + e.reasons.join('; ') + '.');
}
function addOrder(o, live) {
  $('#d-orders').prepend(el('tr', { class: live && !reduced ? 'flash ' + (o.side === 'buy' ? 'g' : 'r') : '' }, el('td', {}, hm(o.t)), el('td', {}, o.side.toUpperCase()), el('td', {}, o.kind), el('td', {}, px(o.price)), el('td', {}, '$' + fmt(o.notional)), el('td', {}, '$' + fmt(o.fee)), el('td', {}, o.note)));
  trim('#d-orders');
}
function trim(sel) { const b = $(sel); while (b.children.length > 300) b.lastChild.remove(); }
function agentsAt(r, k) {
  for (const [t] of AGENTS) {
    const a = r.agents[t]; const row = $('#ag-' + t); if (!row) continue;
    const on = t === 'logger' || (r.rules && r.rules[t] && r.rules[t].enabled);
    const checks = Math.round(a.checks * k), fail = Math.round(a.fail * k);
    row.querySelector('.dot').className = 'dot ' + (!on ? 'idle' : (k < 1 ? 'live' : 'done'));
    row.querySelector('.ag-n').textContent = on ? checks + ' checks · ' + fail + ' fails' : 'off';
  }
}
function ticker(r, bar, n) {
  const s = r.summary;
  $('#d-ticker-text').textContent = [ 'SIMULATED REPLAY', (last.demo ? 'DEMO token' : 'CSV') + ' ' + px(bar[4]), 'bar volume ' + fmt(bar[5], 0), bar[6] ? 'market cap $' + fmt(bar[6], 0) : 'no market-cap data', 'closed paper trades ' + n, 'fees so far modelled at ' + $('#d-fee').value + ' bps', 'not a signal · not advice' ].join('   •   ');
  void s;
}

// ---------- canvases ----------
function ctx(id) { const c = $(id); const r = c.getBoundingClientRect(); const d = devicePixelRatio || 1; const w = Math.max(10, r.width), h = Math.max(10, r.height); if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return { g, w, h }; }
function drawMain(tNow) {
  if (activeTab === 'equity') return drawLine('#c-main', last.equity.filter(p => p[0] <= tNow), '#5cc8ff');
  if (activeTab === 'drawdown') { let pk = -Infinity; return drawLine('#c-main', last.equity.filter(p => p[0] <= tNow).map(p => { pk = Math.max(pk, p[1]); return [p[0], (p[1] / pk - 1) * 100]; }), '#ff8a8a'); }
  const { g, w, h } = ctx('#c-main'); const end = rows.findIndex(x => x[0] > tNow); const upto = end === -1 ? rows.length : Math.max(1, end);
  const n = Math.min(upto, w < 500 ? 90 : 180); const seg = rows.slice(upto - n, upto);
  let lo = Infinity, hi = -Infinity, vmax = 0; for (const b of seg) { lo = Math.min(lo, b[3]); hi = Math.max(hi, b[2]); vmax = Math.max(vmax, b[5] || 0); }
  const ph = h * 0.78, y = v => 6 + (hi - v) / ((hi - lo) || 1) * (ph - 12), bw = w / n;
  // volume-at-price heat, computed only from the bars shown
  const bins = 24, heat = new Array(bins).fill(0); for (const b of seg) { const k = Math.min(bins - 1, Math.floor((b[4] - lo) / ((hi - lo) || 1) * bins)); heat[k] += b[5] || 0; }
  const hmax = Math.max(...heat, 1); for (let k = 0; k < bins; k++) { g.fillStyle = 'rgba(92,200,255,' + (0.18 * heat[k] / hmax) + ')'; const yy = y(lo + (k + 1) / bins * (hi - lo)); g.fillRect(0, yy, w, (ph - 12) / bins); }
  seg.forEach((b, k) => {
    const x = k * bw + bw / 2, up = b[4] >= b[1]; g.strokeStyle = g.fillStyle = up ? '#4ade80' : '#ff8a8a';
    g.beginPath(); g.moveTo(x, y(b[2])); g.lineTo(x, y(b[3])); g.stroke();
    g.fillRect(x - bw * 0.35, Math.min(y(b[1]), y(b[4])), Math.max(1, bw * 0.7), Math.max(1, Math.abs(y(b[1]) - y(b[4]))));
    g.globalAlpha = 0.5; g.fillRect(x - bw * 0.35, h - (b[5] || 0) / (vmax || 1) * h * 0.2, Math.max(1, bw * 0.7), (b[5] || 0) / (vmax || 1) * h * 0.2); g.globalAlpha = 1;
  });
  const t0 = seg[0][0], t1 = seg[seg.length - 1][0];
  for (const o of last.orders) if (o.t >= t0 && o.t <= t1) { const k = seg.findIndex(b => b[0] >= o.t); const x = k * bw + bw / 2, yy = y(o.price); g.fillStyle = o.side === 'buy' ? '#5cc8ff' : '#ffd166'; g.beginPath(); g.moveTo(x, yy + (o.side === 'buy' ? 10 : -10)); g.lineTo(x - 5, yy + (o.side === 'buy' ? 18 : -18)); g.lineTo(x + 5, yy + (o.side === 'buy' ? 18 : -18)); g.fill(); }
  g.fillStyle = '#aab7ca'; g.font = '11px system-ui'; g.fillText(px(hi), 4, 14); g.fillText(px(lo), 4, ph - 4);
}
function drawLine(id, pts, color) {
  const { g, w, h } = ctx(id); if (pts.length < 2) return;
  let lo = Infinity, hi = -Infinity; for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0] || t0 + 1; const x = t => (t - t0) / ((t1 - t0) || 1) * (w - 8) + 4, y = v => 6 + (hi - v) / ((hi - lo) || 1) * (h - 12);
  g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(x(p[0]), y(p[1])) : g.moveTo(x(p[0]), y(p[1]))); g.stroke();
  g.fillStyle = '#aab7ca'; g.font = '11px system-ui'; g.fillText(fmt(hi), 6, 14); g.fillText(fmt(lo), 6, h - 4);
}
function drawEquity(pts) { drawLine('#c-equity', pts, '#5cc8ff'); }
function drawPnl(closed) {
  const { g, w, h } = ctx('#c-pnl'); if (!closed.length) { g.fillStyle = '#aab7ca'; g.font = '12px system-ui'; g.fillText('No closed paper trades yet', 8, h / 2); return; }
  const m = Math.max(...closed.map(x => Math.abs(x.pnl)), 1), bw = Math.min(28, (w - 8) / closed.length);
  g.fillStyle = '#2a3856'; g.fillRect(0, h / 2, w, 1);
  closed.forEach((x, k) => { g.fillStyle = x.pnl >= 0 ? '#4ade80' : '#ff8a8a'; const bh = Math.abs(x.pnl) / m * (h / 2 - 6); g.fillRect(4 + k * bw, x.pnl >= 0 ? h / 2 - bh : h / 2, Math.max(2, bw - 3), bh); });
}

// ---------- sweep / compare output ----------
function renderSweep(sw) {
  const keys = sw.results.length ? Object.keys(sw.results[0].values) : [];
  $('#d-cmp-out').replaceChildren(el('h3', {}, 'Parameter sweep: top ' + sw.results.length + ' of ' + sw.tested), el('p', { class: 'warn' }, 'The “best” row is the setting that fitted this past data best. Expect it to do worse on new data (overfitting).'),
    el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Sweep results' }, el('table', {}, el('thead', {}, el('tr', {}, ...keys.map(k => el('th', { scope: 'col' }, k)), ...['Return', 'Max DD', 'Trades', 'Skipped'].map(k => el('th', { scope: 'col' }, k)))),
      el('tbody', {}, ...sw.results.map(r => el('tr', {}, ...keys.map(k => el('td', {}, String(r.values[k]))), el('td', {}, fmt(r.return_pct) + '%'), el('td', {}, fmt(r.max_drawdown_pct) + '%'), el('td', {}, r.trades), el('td', {}, r.skipped)))))));
}
function renderCompareTable(results) {
  const box = $('#d-cmp-out'); if (results.length < 2) { box.replaceChildren(); return; }
  box.replaceChildren(el('h3', {}, 'Rule-set comparison (same data)'), el('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Comparison' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Rule set', 'Return', 'Max DD', 'Trades', 'Wins', 'Skipped', 'Fees'].map(k => el('th', { scope: 'col' }, k)))),
    el('tbody', {}, ...results.map(r => el('tr', {}, el('td', {}, r.name), el('td', {}, fmt(r.summary.return_pct) + '%'), el('td', {}, fmt(r.summary.max_drawdown_pct) + '%'), el('td', {}, r.summary.trades), el('td', {}, r.summary.winning_trades), el('td', {}, r.summary.skipped), el('td', {}, '$' + fmt(r.summary.fees_paid))))))),
    el('p', { class: 'muted' }, 'The desk panels below show the first rule set.'));
}

// ---------- init ----------
function sweepOptions() {
  const opts = [];
  for (const t of TYPES) for (const [k, label, step] of FIELDS[t].f) if (typeof step === 'number') opts.push([t + '.' + k, FIELDS[t].title + ': ' + label]);
  for (const n of ['1', '2']) $('#sw-param' + n).append(...opts.map(([v, l]) => el('option', { value: v }, l)));
}
function tabs() {
  for (const b of document.querySelectorAll('[role=tab]')) b.addEventListener('click', () => {
    const grp = b.closest('[role=tablist]');
    for (const x of grp.querySelectorAll('[role=tab]')) { const on = x === b; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; const p = $('#' + x.getAttribute('aria-controls')); if (p && !x.dataset.chart) p.hidden = !on; }
    if (b.dataset.chart) { activeTab = b.dataset.chart; if (last && !anim) drawMain(Infinity); }
  });
}
async function init() {
  buildCards(); sweepOptions(); tabs();
  for (const [t, code, label] of AGENTS) $('#d-agents').append(el('li', { id: 'ag-' + t }, el('span', { class: 'dot idle', 'aria-hidden': 'true' }), el('b', {}, code), el('span', { class: 'muted' }, ' ' + label), el('span', { class: 'ag-n' }, 'idle')));
  const FALLBACK_PRESETS = {
    conservative: {
      copy_trigger: { enabled: true, min_buy_usd: 20 }, floor: { enabled: true, min_market_cap: 10000 },
      sizing: { enabled: true, mode: 'risk_pct', risk_pct: 1, test_bet_pct: 0, max_pct_of_mc: 0.5, max_equity_pct: 20 },
      stop: { enabled: true, pct: 10 }, take_profit: { enabled: true, first_mult: 1.2, first_frac: 0.5, final_mult: 1.4 },
      trail: { enabled: false, activate_pct: 5, trail_pct: 10 }, headline: { enabled: false, wait_close_in_favor: true, leverage: 1, margin_stop_pct: 10, trail_after_pct: 10, trail_pct: 5, max_hours: 3, flat_by_hour_utc: 7 },
      time_limits: { enabled: true, max_hours: 4 },
    },
  };
  [plan, presets] = await Promise.all([getPlan(), api('/api/desk/presets').then(x => x.presets).catch(() => FALLBACK_PRESETS)]);
  const L = plan.limits || {};
  $('#d-plan').textContent = (plan.signedIn ? TIER_NAME[plan.tier] + ' plan' : 'Not signed in (guest)') + ': ' + (L.desk_csv ? 'CSV or DEMO replay, up to ' + Number(L.desk_max_bars).toLocaleString() + ' bars, ' + L.desk_runs_per_day + ' replays a day.' : 'DEMO replay only' + (plan.signedIn ? ', ' + L.desk_runs_per_day + ' replays a day.' : '. Sign in for a saved rule set.'));
  $('#d-csv-row').classList.toggle('locked', !L.desk_csv);
  if (presets) applyPreset('conservative'); else say(msg, 'Could not load presets. Check your connection and reload.', 'bad');
  $('#d-preset-cons').addEventListener('click', () => applyPreset('conservative'));
  $('#d-preset-aggr').addEventListener('click', () => applyPreset('aggressive_example'));
  $('#d-file').addEventListener('change', onFile);
  $('#d-form').addEventListener('submit', e => { e.preventDefault(); run('single'); });
  $('#d-save').addEventListener('click', saveSet);
  $('#d-run-compare').addEventListener('click', () => run('compare'));
  $('#d-run-sweep').addEventListener('click', () => run('sweep'));
  $('#d-skip').addEventListener('click', () => { if (anim) { stopAnim(); $('#d-instant').checked = true; play(); $('#d-instant').checked = false; } });
  $('#d-export').addEventListener('click', () => { if (!last) return; downloadText('traderflo-paper-trades.csv', toCSV(last.trades.map(x => ({ ...x, entry_time: new Date(x.entry_time).toISOString(), exit_time: new Date(x.exit_time).toISOString() })), ['kind', 'side', 'leverage', 'entry_time', 'entry', 'exit_time', 'exit', 'pnl', 'return_pct', 'reason', 'test_bet'])); });
  $('#d-sample').addEventListener('click', () => downloadText('traderflo-desk-sample.csv', 'time,open,high,low,close,volume,market_cap,copy_buy_usd,headline\n2026-01-05T00:00:00Z,1.00,1.02,0.99,1.01,1200,12000,,\n2026-01-05T00:01:00Z,1.01,1.05,1.00,1.04,3400,12400,45,\n2026-01-05T00:02:00Z,1.04,1.06,1.02,1.03,2100,12300,,1\n'));
  loadSaved();
  addEventListener('resize', () => { if (last && !anim) { drawMain(Infinity); drawEquity(last.equity); drawPnl(last.trades); } });
  if (presets && !plan.signedIn) run('single');
  else if (presets) say(msg, 'Press “Run paper replay” to replay the DEMO session (uses 1 of your daily replays).');
}
init();
