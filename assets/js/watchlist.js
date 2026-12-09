import { $, el, sb, say, friendly, getPlan, tvWidget, TIER_NAME } from './core.js';
const DEFAULTS = ['FOREXCOM:SPXUSD', 'NASDAQ:AAPL', 'NASDAQ:MSFT', 'AMEX:SPY', 'BITSTAMP:BTCUSD', 'BITSTAMP:ETHUSD', 'FX_IDC:EURUSD'];
const msg = $('#wl-msg'); let plan;
function render(symbols, label) {
  tvWidget($('#quotes'), 'market-quotes', { showSymbolLogo: true, symbolsGroups: [{ name: label, symbols: symbols.map(s => ({ name: s, displayName: s.split(':').pop() })) }] }, 'Live quotes for ' + label);
}
async function load() {
  plan = await getPlan();
  if (!plan.signedIn) {
    $('#wl-signed-out').classList.remove('hidden'); $('#wl-signed-in').classList.add('hidden');
    render(DEFAULTS, 'Sample watchlist'); return;
  }
  $('#wl-signed-out').classList.add('hidden'); $('#wl-signed-in').classList.remove('hidden');
  const { data, error } = await sb.from('watchlist_items').select('id,symbol,position,created_at').order('position').order('created_at');
  if (error) { say(msg, friendly(error), 'bad'); return; }
  const lim = plan.limits ? plan.limits.watchlist_symbols : '?';
  $('#wl-usage').textContent = data.length + ' of ' + lim + ' symbols used on the ' + TIER_NAME[plan.tier] + ' plan.';
  const list = $('#wl-list');
  list.replaceChildren(...data.map(r => el('li', {},
    el('a', { href: '../markets/?symbol=' + encodeURIComponent(r.symbol) }, r.symbol), ' ',
    el('button', { class: 'btn small secondary', type: 'button', 'aria-label': 'Remove ' + r.symbol, onclick: async () => {
      const { error: e } = await sb.from('watchlist_items').delete().eq('id', r.id);
      if (e) say(msg, friendly(e), 'bad'); else { say(msg, r.symbol + ' removed.', 'ok'); load(); }
    } }, 'Remove'))));
  if (!data.length) list.replaceChildren(el('li', { class: 'muted' }, 'No symbols yet. Add one above.'));
  render(data.length ? data.map(r => r.symbol) : DEFAULTS, data.length ? 'My watchlist' : 'Sample watchlist');
}
$('#wl-form').addEventListener('submit', async e => {
  e.preventDefault();
  const s = $('#wl-symbol').value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9:._!/-]{0,39}$/.test(s)) { say(msg, 'Use a TradingView symbol such as NASDAQ:AAPL or BITSTAMP:BTCUSD.', 'bad'); return; }
  const { error } = await sb.from('watchlist_items').insert({ symbol: s });
  if (error) say(msg, error.code === '23505' ? s + ' is already on your list.' : friendly(error), 'bad');
  else { $('#wl-symbol').value = ''; say(msg, s + ' added.', 'ok'); load(); }
});
load();
