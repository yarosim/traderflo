// Shared educational cost arithmetic for the calculator and journal.
// Defaults are assumptions, not a broker quote.
// Commission 0.10% per side: Binance Regular User spot maker/taker 0.100%.
// https://www.binance.com/en/fee/trading
// https://www.binance.com/en/support/faq/detail/115000429332
// Fixed commission 0: some brokers advertise commission-free stock/ETF trades; confirm your own schedule.
// https://www.investor.gov/introduction-investing/general-resources/news-alerts/alerts-bulletins/investor-bulletins-24
// Slippage 0.05% per side: educational placeholder. Bid-ask spread is a hidden cost, not a measured average.
// https://www.investor.gov/introduction-investing/investing-basics/glossary/bid-ask-spread
export const COST_DEFAULTS = {
  commissionPct: 0.10,
  commissionFixed: 0,
  slippagePct: 0.05,
  startEquity: 10000,
};

export function journalRoundTripCost({ entry, exit, quantity, multiplier, commissionPct, commissionFixed, slippagePct, extraFees }) {
  const q = Number(quantity) || 0, m = Number(multiplier) || 1;
  const pxIn = Number(entry) || 0, pxOut = Number(exit);
  const pct = (Number(commissionPct) || 0) + (Number(slippagePct) || 0);
  const sides = Number.isFinite(pxOut) && pxOut > 0 ? 2 : 1;
  const notionIn = pxIn * q * m;
  const notionOut = Number.isFinite(pxOut) && pxOut > 0 ? pxOut * q * m : 0;
  const variable = (pct / 100) * (notionIn + notionOut);
  const fixed = (Number(commissionFixed) || 0) * sides;
  const extra = Number(extraFees) || 0;
  return Math.max(0, variable + fixed + extra);
}

export function grossPnl(row) {
  if (row.exit_price === null || row.exit_price === undefined || row.exit_price === '') return null;
  const dir = row.side === 'short' ? -1 : 1;
  return (Number(row.exit_price) - Number(row.entry_price)) * dir * Number(row.quantity) * Number(row.multiplier || 1);
}
