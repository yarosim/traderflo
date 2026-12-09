import { $, tvWidget } from './core.js';
tvWidget($('#tape'), 'ticker-tape', { symbols: [
  { proName: 'FOREXCOM:SPXUSD', title: 'S&P 500' }, { proName: 'FOREXCOM:NSXUSD', title: 'US 100' }, { proName: 'NASDAQ:AAPL', title: 'Apple' },
  { proName: 'FX_IDC:EURUSD', title: 'EUR/USD' }, { proName: 'BITSTAMP:BTCUSD', title: 'Bitcoin' }, { proName: 'BITSTAMP:ETHUSD', title: 'Ethereum' } ],
  showSymbolLogo: true, displayMode: 'adaptive' }, 'Live ticker tape from TradingView');
