import { $, tvWidget } from './core.js';
const form = $('#chart-form'), input = $('#chart-symbol');
const params = new URLSearchParams(location.search);
const sym = (params.get('symbol') || 'NASDAQ:AAPL').toUpperCase().replace(/[^A-Z0-9:._!/-]/g, '');
input.value = sym;
function chart(s) { tvWidget($('#chart'), 'advanced-chart', { symbol: s, interval: 'D', timezone: 'Etc/UTC', theme: 'dark', style: '1', allow_symbol_change: true, support_host: 'https://www.tradingview.com' }, 'Interactive price chart for ' + s); }
chart(sym);
form.addEventListener('submit', e => { e.preventDefault(); const s = input.value.trim().toUpperCase().replace(/[^A-Z0-9:._!/-]/g, ''); if (s) { history.replaceState(null, '', '?symbol=' + encodeURIComponent(s)); chart(s); } });
const scr = $('#screener-market');
function screener() {
  const m = scr.value;
  if (m === 'crypto') tvWidget($('#screener'), 'crypto-mkt-screener', { defaultColumn: 'performance', screener_type: 'crypto_mkt', displayCurrency: 'USD' }, 'Crypto market screener from TradingView');
  else tvWidget($('#screener'), 'screener', { defaultColumn: 'performance', defaultScreen: m === 'forex' ? 'general' : 'most_capitalized', market: m, showToolbar: true }, 'Market screener from TradingView');
}
scr.addEventListener('change', screener); screener();
