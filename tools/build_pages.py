#!/usr/bin/env python3
"""Builds TraderFlo's static HTML pages (shared header, footer, CSP, risk banner). Run: python3 tools/build_pages.py"""
import os, html
END = "<" + "/scr" + "ipt>"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://yarosim.github.io/traderflo/"
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; "
       "connect-src 'self' https://jalyoqhfvjgkdpplxfbn.supabase.co https://traderflo-api.yarosimpro.workers.dev; "
       "frame-src https://www.tradingview-widget.com; form-action 'self'; object-src 'none'; base-uri 'self'; upgrade-insecure-requests")
NAV = [("", "Home"), ("markets/", "Markets"), ("watchlist/", "Watchlist"), ("calculator/", "Risk calculator"),
       ("journal/", "Journal"), ("backtest/", "Backtester"), ("desk/", "Strategy Desk"), ("pricing/", "Pricing")]
RISK = ("<strong>Educational tools, not financial advice.</strong> Trading involves risk of loss, including more than you invest with leverage. "
        "Past or hypothetical results do not guarantee future results.")

def page(path, title, desc, body, script=None, h1=None):
    depth = path.count("/")
    base = "../" * depth if depth else "./"
    if path == "404":
        base = "/traderflo/"
    nav = "".join('<a href="%s%s"%s>%s</a>' % (base, p, ' aria-current="page"' if p == path else "", n) for p, n in NAV)
    scripts = '<script src="%sassets/js/vendor/supabase-2.120.0.js" defer>%s\n<script type="module" src="%sassets/js/core.js">%s' % (base, END, base, END)
    if script:
        scripts += '\n<script type="module" src="%sassets/js/%s">%s' % (base, script, END)
    doc = f"""<!doctype html>
<html lang="en" data-base="{base}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<link rel="canonical" href="{SITE}{path}">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{SITE}{path}">
<link rel="icon" href="{base}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="{base}assets/css/style.css">
{scripts}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap">
<a class="brand" href="{base}">Trader<span>Flo</span></a>
<nav class="main" aria-label="Main">{nav}</nav>
<div id="authbox" aria-live="polite"></div>
</div></header>
<div class="risk" role="note"><div class="wrap">{RISK} <a href="{base}risk/">Risk disclosure</a></div></div>
<main id="main"><div class="wrap">
{body}
</div></main>
<footer class="site"><div class="wrap">
<p>{RISK}</p>
<p>TraderFlo provides software tools for education and record-keeping. Nothing here is a recommendation to buy or sell any security, currency, commodity or crypto-asset. TraderFlo is not a broker, investment adviser or exchange, and does not execute trades.</p>
<p>Charts, quotes and screeners are free widgets by <a href="https://www.tradingview.com/" rel="noopener nofollow">TradingView</a>; some exchanges' quotes are delayed. Backtests run only on data you supply or on labelled synthetic demo data.</p>
<p><a href="{base}terms/">Terms</a> · <a href="{base}privacy/">Privacy</a> · <a href="{base}risk/">Risk disclosure</a> · <a href="{base}pricing/">Pricing</a> · <a href="https://github.com/yarosim/traderflo/security/advisories/new" rel="noopener">Report a security issue</a></p>
<p>&copy; 2026 TraderFlo. Built with AI assistance and reviewed for accuracy.</p>
</div></footer>
</body>
</html>
"""
    out = os.path.join(ROOT, path, "index.html") if path else os.path.join(ROOT, "index.html")
    if path == "404":
        out = os.path.join(ROOT, "404.html")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as f:
        f.write(doc)

TIERS_TABLE = """<div class="table-wrap" tabindex="0" role="region" aria-label="Plan comparison"><table>
<caption class="muted">What each plan includes. Limits are enforced on our servers.</caption>
<thead><tr><th scope="col">Feature</th><th scope="col">Free</th><th scope="col">Pro</th><th scope="col">Elite</th></tr></thead>
<tbody>
<tr><th scope="row">Live charts, quotes and screeners (TradingView widgets)</th><td>Yes</td><td>Yes</td><td>Yes</td></tr>
<tr><th scope="row">Position-size and risk calculator (stocks, crypto, forex, futures)</th><td>Unlimited</td><td>Unlimited</td><td>Unlimited</td></tr>
<tr><th scope="row">Saved watchlist symbols</th><td>10</td><td>100</td><td>500</td></tr>
<tr><th scope="row">Trade journal</th><td>30 new trades per month</td><td>Unlimited</td><td>Unlimited</td></tr>
<tr><th scope="row">Journal stats</th><td>Basic: P&amp;L, win rate, averages</td><td>Advanced: expectancy, profit factor, R, drawdown, by setup / symbol / weekday</td><td>Advanced</td></tr>
<tr><th scope="row">CSV import and export</th><td>Yes</td><td>Yes</td><td>Yes</td></tr>
<tr><th scope="row">Backtests per 24 hours</th><td>3</td><td>50</td><td>300</td></tr>
<tr><th scope="row">Bars per backtest</th><td>1,000</td><td>5,000</td><td>20,000</td></tr>
<tr><th scope="row">Backtest strategies</th><td>SMA crossover</td><td>SMA, EMA, RSI mean reversion, Donchian breakout</td><td>All four</td></tr>
<tr><th scope="row">Parameter sweep (optimisation grid)</th><td>–</td><td>–</td><td>Up to 100 combinations</td></tr>
<tr><th scope="row">Strategy Desk: saved rule sets</th><td>1</td><td>10</td><td>Unlimited</td></tr>
<tr><th scope="row">Strategy Desk: rule types</th><td>Copy trigger, floor, sizing, stop, take profit, time limit</td><td>All 8, adds trailing stop and headline filter</td><td>All 8</td></tr>
<tr><th scope="row">Strategy Desk: paper replay data</th><td>Synthetic DEMO session, 20 replays / day</td><td>DEMO or your CSV, 10,000 bars, 100 replays / day</td><td>DEMO or your CSV, 25,000 bars, 500 replays / day</td></tr>
<tr><th scope="row">Strategy Desk: sweeps and comparisons</th><td>–</td><td>–</td><td>Sweep up to 100 combinations; compare up to 5 rule sets</td></tr>
</tbody></table></div>"""

page("", "TraderFlo: risk calculator, trade journal and backtester for retail traders",
 "Free trading tools: position-size calculator, trade journal with P&L stats, simple strategy backtests and live TradingView charts. Educational only.",
 f"""<h1>Plan the risk. Log the trade. Test the idea.</h1>
<p class="lead">TraderFlo is a free toolkit for self-directed traders: size every position from your stop, keep an honest trade journal, and backtest simple rules on your own data before risking money.</p>
<p><a class="btn" href="account/#signup">Create a free account</a> <a class="btn secondary" href="calculator/">Try the risk calculator (no sign-up)</a></p>
<div id="tape" data-h="h-tape" aria-label="Market ticker"></div>
<h2>What you can do today</h2>
<div class="grid g3">
<div class="card"><h3>Position-size calculator</h3><p>Shares, coins, forex lots or futures contracts from your account size, risk % and stop distance, with reward-to-risk and margin.</p><a href="calculator/">Open the calculator</a></div>
<div class="card"><h3>Trade journal</h3><p>Log entries, stops, exits and fees. TraderFlo works out P&amp;L, R-multiples, win rate and averages. Import or export CSV any time.</p><a href="journal/">Open the journal</a></div>
<div class="card"><h3>Backtester</h3><p>Test SMA crossover (and on paid plans EMA, RSI and breakout rules) on a CSV of your own price data. No look-ahead: signals fill at the next bar's open, with fees.</p><a href="backtest/">Open the backtester</a></div>
<div class="card"><h3>Strategy Desk (paper only)</h3><p>Write entry and exit rules as cards, then replay them minute by minute on a labelled DEMO session or your own CSV. See every paper order, every skipped entry and why.</p><a href="desk/">Open the Strategy Desk</a></div>
<div class="card"><h3>Live markets</h3><p>Interactive charts and screeners for US stocks, ETFs, forex and crypto, from TradingView's free widgets.</p><a href="markets/">Open markets</a></div>
<div class="card"><h3>Watchlist</h3><p>Save the symbols you follow and see live quotes in one place.</p><a href="watchlist/">Open the watchlist</a></div>
<div class="card"><h3>Your data stays yours</h3><p>Each account only ever sees its own rows. Export everything as CSV, or delete your account and data in one click.</p><a href="privacy/">Privacy</a></div>
</div>
<h2>Plans</h2>
<p>Free works fully today. Pro and Elite raise the limits and add advanced analytics; they open soon.</p>
{TIERS_TABLE}
<p><a href="pricing/">See pricing</a></p>
<div class="notice"><p><strong>No signals, no promises.</strong> TraderFlo never tells you what to buy or sell and makes no claims about profits. Backtest results are hypothetical and leave out slippage, taxes and liquidity.</p></div>""", "home.js")

page("markets/", "Live markets: charts and screeners | TraderFlo", "Interactive TradingView charts and screeners for US stocks, forex and crypto.",
 """<h1>Markets</h1>
<p class="lead">Live and delayed market data by TradingView. Quotes from some exchanges are delayed; TradingView labels them. Coverage: US stocks and ETFs, major indices, forex, futures and crypto.</p>
<form id="chart-form" class="row" role="search"><div class="row"><div><label for="chart-symbol">Symbol (TradingView format, e.g. NASDAQ:AAPL, BITSTAMP:BTCUSD, FX:EURUSD)</label><input id="chart-symbol" name="symbol" autocomplete="off" spellcheck="false"></div><div><label for="chart-go" class="muted">&nbsp;</label><button id="chart-go" class="btn" type="submit">Show chart</button></div></div></form>
<div id="chart" data-h="h-chart"></div>
<h2>Screener</h2>
<div class="row"><div><label for="screener-market">Market</label><select id="screener-market"><option value="america">US stocks</option><option value="crypto">Crypto</option><option value="forex">Forex</option></select></div></div>
<div id="screener" data-h="h-screener"></div>
<p class="muted">Screener columns and any "technical rating" shown inside the widget are TradingView's own data summaries, not TraderFlo recommendations.</p>""", "markets.js")

page("watchlist/", "Watchlist with live quotes | TraderFlo", "Save the symbols you follow and see live quotes. Free plan: 10 symbols.",
 """<h1>Watchlist</h1>
<div id="wl-signed-out" class="notice hidden"><p>You are seeing a sample list. <a href="../account/#signup">Create a free account</a> to save up to 10 symbols of your own.</p></div>
<div id="wl-signed-in" class="hidden">
<form id="wl-form" class="row"><div><label for="wl-symbol">Add a symbol (e.g. NASDAQ:NVDA, AMEX:SPY, BITSTAMP:BTCUSD, FX_IDC:EURUSD)</label><input id="wl-symbol" name="symbol" required maxlength="40" autocomplete="off" spellcheck="false"></div><div><label for="wl-add" class="muted">&nbsp;</label><button id="wl-add" class="btn" type="submit">Add</button></div></form>
<p id="wl-usage" class="muted"></p>
<ul id="wl-list"></ul>
</div>
<p id="wl-msg" class="msg" role="status" aria-live="polite"></p>
<div id="quotes" data-h="h-quotes"></div>""", "watchlist.js")

page("calculator/", "Position-size and risk calculator | TraderFlo", "Free position-size calculator for stocks, crypto, forex lots and futures contracts, from account size, risk % and stop.",
 """<h1>Position-size and risk calculator</h1>
<p class="lead">Size a trade from the most you are willing to lose. Works without an account. Nothing you type leaves your browser.</p>
<form id="calc" class="card" novalidate>
<div class="row">
<div><label for="c-market">Market</label><select id="c-market"><option value="stock">Stocks / ETFs</option><option value="crypto">Crypto</option><option value="forex">Forex</option><option value="futures">Futures</option></select></div>
<div><label for="c-balance">Account balance</label><input id="c-balance" type="number" inputmode="decimal" min="0" step="any" value="10000"></div>
<div><label for="c-risk">Risk per trade (%)</label><input id="c-risk" type="number" inputmode="decimal" min="0" max="100" step="any" value="1"></div>
</div>
<div class="row">
<div><label for="c-entry">Entry price</label><input id="c-entry" type="number" inputmode="decimal" min="0" step="any" value="100"></div>
<div><label for="c-stop">Stop-loss price</label><input id="c-stop" type="number" inputmode="decimal" min="0" step="any" value="95"></div>
<div><label for="c-target">Target price (optional)</label><input id="c-target" type="number" inputmode="decimal" min="0" step="any" value="110"></div>
<div><label for="c-leverage">Leverage (optional, e.g. 2)</label><input id="c-leverage" type="number" inputmode="decimal" min="0" step="any"></div>
</div>
<div class="row" data-for="crypto"><div><label for="c-decimals">Decimal places allowed by your exchange</label><input id="c-decimals" type="number" min="0" max="8" step="1" value="4"></div></div>
<div class="row" data-for="forex">
<div><label for="c-pip">Pip size (0.0001; 0.01 for JPY pairs)</label><input id="c-pip" type="number" step="any" value="0.0001"></div>
<div><label for="c-lot">Units per standard lot</label><input id="c-lot" type="number" step="any" value="100000"></div>
<div><label for="c-conv">Quote-to-account currency rate (1 if quote is your currency)</label><input id="c-conv" type="number" step="any" value="1"></div>
</div>
<div class="row" data-for="futures"><div><label for="c-pointvalue">Point value per contract (e.g. ES 50, NQ 20, CL 1000)</label><input id="c-pointvalue" type="number" step="any" value="50"></div></div>
<button class="btn" type="submit">Calculate</button>
</form>
<h2>Result</h2>
<div id="calc-out" aria-live="polite"></div>
<p class="muted">Sizes are rounded down. Check your broker's contract specs, minimum order size, fees and margin rules before trading.</p>""", "calculator.js")

page("journal/", "Trade journal with P&L stats | TraderFlo", "Log trades, track P&L, R-multiples and win rate. Free plan: 30 new trades per month. CSV import and export.",
 """<h1>Trade journal</h1>
<div id="j-signed-out" class="notice"><p><a href="../account/#signup">Create a free account</a> or <a href="../account/">sign in</a> to keep a private trade journal. Only you can see your trades.</p></div>
<div id="j-app" class="hidden">
<p id="j-usage" class="muted"></p>
<form id="j-form" class="card">
<div class="row">
<div><label for="j-market">Market</label><select id="j-market" name="market"><option value="stock">Stock</option><option value="etf">ETF</option><option value="crypto">Crypto</option><option value="forex">Forex</option><option value="futures">Futures</option><option value="options">Options</option><option value="other">Other</option></select></div>
<div><label for="j-symbol">Symbol</label><input id="j-symbol" name="symbol" required maxlength="40"></div>
<div><label for="j-side">Side</label><select id="j-side" name="side"><option value="long">Long</option><option value="short">Short</option></select></div>
<div><label for="j-qty">Quantity</label><input id="j-qty" name="quantity" type="number" step="any" min="0" required></div>
<div><label for="j-mult">Multiplier (100 for options, point value for futures)</label><input id="j-mult" name="multiplier" type="number" step="any" min="0" value="1"></div>
</div>
<div class="row">
<div><label for="j-entry">Entry price</label><input id="j-entry" name="entry_price" type="number" step="any" min="0" required></div>
<div><label for="j-stop">Stop price (for R)</label><input id="j-stop" name="stop_price" type="number" step="any" min="0"></div>
<div><label for="j-exit">Exit price (blank if open)</label><input id="j-exit" name="exit_price" type="number" step="any" min="0"></div>
<div><label for="j-fees">Fees and commissions</label><input id="j-fees" name="fees" type="number" step="any" min="0" value="0"></div>
</div>
<div class="row">
<div><label for="j-opened">Opened</label><input id="j-opened" name="opened_at" type="datetime-local"></div>
<div><label for="j-closed">Closed</label><input id="j-closed" name="closed_at" type="datetime-local"></div>
<div><label for="j-setup">Setup / tag</label><input id="j-setup" name="setup" maxlength="60"></div>
</div>
<div><label for="j-notes">Notes</label><textarea id="j-notes" name="notes" maxlength="2000"></textarea></div>
<p><button id="j-submit" class="btn" type="submit">Add trade</button> <button id="j-cancel" class="btn secondary hidden" type="button">Cancel edit</button></p>
</form>
<p id="j-msg" class="msg" role="status" aria-live="polite"></p>
<h2>Stats</h2>
<div id="j-stats" class="grid g4"></div>
<p><button id="j-adv" class="btn secondary" type="button">Show advanced analytics (Pro and Elite)</button></p>
<div id="j-adv-out" aria-live="polite"></div>
<h2>Trades</h2>
<p><button id="j-export" class="btn small secondary" type="button">Export CSV</button> <label for="j-import" class="btn small secondary">Import CSV</label><input id="j-import" type="file" accept=".csv,text/csv" class="sr-only"></p>
<div class="table-wrap" tabindex="0" role="region" aria-label="Your trades"><table><thead><tr><th scope="col">Date</th><th scope="col">Symbol</th><th scope="col">Market</th><th scope="col">Side</th><th scope="col">Qty</th><th scope="col">Entry</th><th scope="col">Exit</th><th scope="col">P&amp;L</th><th scope="col">R</th><th scope="col">Actions</th></tr></thead><tbody id="j-rows"></tbody></table></div>
</div>""", "journal.js")

page("backtest/", "Strategy backtester | TraderFlo", "Backtest SMA, EMA, RSI and breakout rules on your own CSV price data. No look-ahead, fees included. Hypothetical results only.",
 """<h1>Backtester</h1>
<p class="lead">Test a simple long-only rule on daily or intraday bars you supply as CSV (columns: date, open, high, low, close). Signals are taken at a bar's close and filled at the next bar's open, with your fee per side.</p>
<div id="bt-signed-out" class="notice hidden"><p>Backtests run on our server so plan limits can be enforced. <a href="../account/#signup">Create a free account</a> (3 backtests a day) or <a href="../account/">sign in</a>.</p></div>
<p id="bt-plan" class="muted"></p>
<div class="grid g2">
<div class="card"><h2>1. Price data</h2>
<p><label for="bt-file">Upload CSV (under 3 MB)</label><input id="bt-file" type="file" accept=".csv,text/csv"></p>
<p><label for="bt-paste">Or paste CSV</label><textarea id="bt-paste" placeholder="date,open,high,low,close"></textarea></p>
<p><button id="bt-paste-load" class="btn small secondary" type="button">Load pasted data</button> <button id="bt-demo" class="btn small secondary" type="button">Use synthetic demo data</button></p>
<p id="bt-data-info" class="muted" aria-live="polite">No data loaded.</p>
<p class="muted">Tip: many brokers and data sites let you download daily OHLC history as CSV. Make sure you have the right to use the data you upload.</p>
</div>
<form id="bt-form" class="card"><h2>2. Strategy</h2>
<div class="row"><div><label for="bt-strategy">Strategy</label><select id="bt-strategy"><option value="sma_cross">SMA crossover (all plans)</option><option value="ema_cross">EMA crossover (Pro, Elite)</option><option value="rsi_reversion">RSI mean reversion (Pro, Elite)</option><option value="donchian_breakout">Donchian breakout (Pro, Elite)</option></select></div>
<div><label for="bt-fee">Fee per side (basis points; 10 = 0.10%)</label><input id="bt-fee" type="number" min="0" max="500" step="any" value="10"></div></div>
<div id="bt-params" class="row"></div>
<p><input id="bt-sweep" type="checkbox"> <label for="bt-sweep" class="muted" class="inline">Parameter sweep (Elite, up to 100 combinations)</label></p>
<div id="bt-sweep-fields" class="row hidden"></div>
<button id="bt-run" class="btn" type="submit">Run backtest</button>
</form>
</div>
<p id="bt-msg" class="msg" role="status" aria-live="polite"></p>
<div id="bt-out" aria-live="polite"></div>
<div class="notice"><p><strong>Hypothetical results.</strong> Backtests ignore slippage, spreads beyond your fee, taxes, borrowing costs and liquidity, and assume fills at the open. A rule that worked on past data may not work in the future. This is not a recommendation to trade.</p></div>""", "backtest.js")

page("desk/", "Strategy Desk: rule builder and paper replay | TraderFlo", "Build copy-trigger, stop, take-profit, trailing and headline rules, then replay them on DEMO data or your own CSV. Paper simulation only.",
 """<h1>Strategy Desk</h1>
<div class="desk-warn" role="note"><p><strong>SIMULATED AND EDUCATIONAL ONLY.</strong> Every number on this desk comes from a paper replay of a labelled DEMO session or a CSV you supply. Nothing is sent to a broker, exchange or wallet, and no real order is ever placed. Past or simulated results do not predict future results. Copy-trading, new tokens and leveraged instruments are high-risk and can lose all of your money quickly. This is not a signal or advice.</p></div>
<p class="lead">Write your entry and exit rules as cards, replay them minute by minute, and see every paper order and every skipped entry with the reason it was skipped.</p>
<p id="d-plan" class="muted" aria-live="polite"></p>
<div class="ticker" aria-hidden="true"><div class="ticker-move"><span id="d-ticker-text">SIMULATED REPLAY • waiting for data • not a signal • not advice</span></div></div>
<form id="d-form" class="card desk-bar" aria-label="Replay settings">
<div class="row">
<div><label for="d-source">Data</label><select id="d-source"><option value="demo">DEMO session (synthetic)</option><option value="csv">My CSV (Pro, Elite)</option></select></div>
<div><label for="d-seed">DEMO session number</label><input id="d-seed" type="number" min="1" max="99999" step="1" value="1"></div>
<div><label for="d-equity">Paper starting equity ($)</label><input id="d-equity" type="number" min="10" step="any" value="1000"></div>
<div><label for="d-fee">Fee per side (bps)</label><input id="d-fee" type="number" min="0" max="500" step="any" value="30"></div>
<div><label for="d-slip">Slippage (bps)</label><input id="d-slip" type="number" min="0" max="500" step="any" value="20"></div>
</div>
<div id="d-csv-row" class="row csv-row"><div><label for="d-file">CSV file: time, open, high, low, close, optional volume, market_cap, copy_buy_usd, headline (+1 / -1)</label><input id="d-file" type="file" accept=".csv,text/csv"></div><div><label for="d-sample" class="muted">Format</label><button id="d-sample" class="btn small secondary" type="button">Download sample CSV</button></div></div>
<p id="d-data-info" class="muted">Only use data you have the right to use.</p>
<p><button class="btn d-run" type="submit">Run paper replay</button> <button id="d-skip" class="btn secondary" type="button">Skip to end</button> <input id="d-instant" type="checkbox"> <label for="d-instant" class="inline">No animation</label></p>
</form>
<p id="d-msg" class="msg" role="status" aria-live="polite"></p>
<p class="src"><span class="badge">Source</span> <span id="d-src-label">DEMO data (synthetic, invented token)</span> <span class="badge sim">SIMULATED</span></p>
<div class="desk">
<section class="panel p-agents" aria-labelledby="h-agents"><h2 id="h-agents">Rule agents</h2><ul id="d-agents" class="agents"></ul></section>
<section class="panel p-acct" aria-labelledby="h-acct"><h2 id="h-acct">Paper account</h2>
<div class="kpis"><div><span>Equity</span><b id="k-equity" class="odo">–</b></div><div><span>Return</span><b id="k-ret" class="odo">–</b></div><div><span>Realized P&amp;L</span><b id="k-realized" class="odo">–</b></div><div><span>Max drawdown</span><b id="k-dd">–</b></div><div><span>Closed trades</span><b id="k-trades" class="odo">–</b></div><div><span>Skipped</span><b id="k-skipped" class="odo">–</b></div></div>
<p class="muted small">Position: <span id="k-pos">Flat</span> · <span id="k-clock">–</span></p>
<canvas id="c-equity" class="cv-sm" role="img" aria-label="Paper equity curve"></canvas></section>
<section class="panel p-chart" aria-labelledby="h-chart"><h2 id="h-chart">Chart</h2>
<div role="tablist" aria-label="Chart view" class="tabs"><button type="button" role="tab" aria-selected="true" aria-controls="c-main-wrap" data-chart="price" id="tab-price">Price and volume</button><button type="button" role="tab" aria-selected="false" aria-controls="c-main-wrap" data-chart="equity" tabindex="-1" id="tab-equity">Equity</button><button type="button" role="tab" aria-selected="false" aria-controls="c-main-wrap" data-chart="drawdown" tabindex="-1" id="tab-dd">Drawdown</button></div>
<div id="c-main-wrap" role="tabpanel" aria-labelledby="tab-price"><canvas id="c-main" class="cv-main" role="img" aria-label="Replay chart: candles, volume, paper order markers and a volume-at-price heat band computed from the bars shown"></canvas></div>
<p class="muted small">Blue arrows are paper buys, yellow arrows paper sells. The shaded band is volume at each price level, computed from these bars (not an order book).</p></section>
<section class="panel p-ctx" aria-labelledby="h-ctx"><h2 id="h-ctx">Context</h2><p><span id="d-match" class="match idle">WAITING</span></p><p id="d-context" aria-live="off">No trigger yet.</p>
<h3>Realized P&amp;L per paper trade</h3><canvas id="c-pnl" class="cv-sm" role="img" aria-label="Realized profit or loss of each closed paper trade"></canvas></section>
<section class="panel p-tables" aria-labelledby="h-tables"><h2 id="h-tables">Scanner</h2>
<div role="tablist" aria-label="Scanner tables" class="tabs"><button type="button" role="tab" aria-selected="true" aria-controls="tp-scan" id="t-scan">All triggers</button><button type="button" role="tab" aria-selected="false" aria-controls="tp-blocked" tabindex="-1" id="t-blocked">Blocked</button><button type="button" role="tab" aria-selected="false" aria-controls="tp-trades" tabindex="-1" id="t-trades">Paper trades</button></div>
<div id="tp-scan" role="tabpanel" aria-labelledby="t-scan"><div class="table-wrap tall" tabindex="0" role="region" aria-label="Trigger events"><table><thead><tr><th scope="col">Time (UTC)</th><th scope="col">Trigger</th><th scope="col">Market cap</th><th scope="col">5m %</th><th scope="col">1h %</th><th scope="col">Status</th></tr></thead><tbody id="d-scan"></tbody></table></div></div>
<div id="tp-blocked" role="tabpanel" aria-labelledby="t-blocked" hidden><div class="table-wrap tall" tabindex="0" role="region" aria-label="Skipped entries"><table><thead><tr><th scope="col">Time (UTC)</th><th scope="col">Trigger</th><th scope="col">Why skipped</th><th scope="col">Detail</th></tr></thead><tbody id="d-blocked"></tbody></table></div><h3>Skip reasons</h3><ul id="d-skipcounts"></ul></div>
<div id="tp-trades" role="tabpanel" aria-labelledby="t-trades" hidden><div class="table-wrap tall" tabindex="0" role="region" aria-label="Paper trades"><table><thead><tr><th scope="col">Entry (UTC)</th><th scope="col">Type</th><th scope="col">Side</th><th scope="col">Entry</th><th scope="col">Exit</th><th scope="col">P&amp;L</th><th scope="col">Return</th><th scope="col">Exit reason</th></tr></thead><tbody id="d-trades"></tbody></table></div><p><button id="d-export" class="btn small secondary" type="button" disabled>Export paper trades CSV</button></p></div>
</section>
<section class="panel p-log" aria-labelledby="h-log"><h2 id="h-log">Paper order log</h2><div class="table-wrap tall" tabindex="0" role="region" aria-label="Paper orders"><table><thead><tr><th scope="col">Time (UTC)</th><th scope="col">Side</th><th scope="col">Type</th><th scope="col">Price</th><th scope="col">Notional</th><th scope="col">Fee</th><th scope="col">Note</th></tr></thead><tbody id="d-orders"></tbody></table></div></section>
</div>
<h2>Summary</h2>
<div id="d-summary" class="grid g4"><p class="muted">Run a replay to see the summary.</p></div>
<h2>Rule builder</h2>
<p>Entry rules (trigger, floor, sizing, headline) must all pass or the entry is skipped and logged with its reasons. Signals are taken at a bar's close and filled at the next bar's open, with your fee and slippage.</p>
<div class="card"><h3>Presets</h3>
<p><button id="d-preset-cons" class="btn small" type="button">Load conservative preset (1% risk)</button></p>
<div class="aggr"><p><strong class="warn">High-risk example.</strong> The aggressive example sizes 98% of equity per trade, uses a 35% stop and simulated 20x leverage on headlines. In real markets rules like these can lose the whole account in one move, and gaps can skip past stops. It needs Pro or Elite (trailing stop and headline rules).</p>
<p><input id="d-ack" type="checkbox"> <label for="d-ack" class="inline">I understand this is a simulated illustration of extreme risk, not a strategy to follow, and that memecoins and leverage can lose all of my money.</label></p>
<p><button id="d-preset-aggr" class="btn small danger" type="button">Load aggressive example</button></p></div>
<input id="d-preset" type="hidden" value="custom"></div>
<div id="d-rules" class="grid g3 rules"></div>
<div class="card"><h3>Save this rule set</h3>
<div class="row"><div><label for="d-name">Name</label><input id="d-name" maxlength="60"></div><div><label for="d-save" class="muted">&nbsp;</label><button id="d-save" class="btn" type="button">Save rule set</button></div></div>
<p id="d-saved-usage" class="muted"></p><ul id="d-saved" class="saved"></ul></div>
<div id="d-elite" class="card"><h3>Compare and sweep (Elite)</h3><p id="d-elite-note" class="muted"></p>
<div class="grid g2"><div><h4>Compare saved rule sets</h4><div id="d-compare-list"></div><button id="d-run-compare" class="btn small d-run" type="button">Compare on the same data</button></div>
<div><h4>Sweep rule values</h4>
<div class="row"><div><label for="sw-param1">Rule value 1</label><select id="sw-param1"><option value="">Choose…</option></select></div><div><label for="sw-from1">From</label><input id="sw-from1" type="number" step="any" value="5"></div><div><label for="sw-to1">To</label><input id="sw-to1" type="number" step="any" value="30"></div><div><label for="sw-step1">Step</label><input id="sw-step1" type="number" step="any" value="5"></div></div>
<div class="row"><div><label for="sw-param2">Rule value 2 (optional)</label><select id="sw-param2"><option value="">None</option></select></div><div><label for="sw-from2">From</label><input id="sw-from2" type="number" step="any" value="1"></div><div><label for="sw-to2">To</label><input id="sw-to2" type="number" step="any" value="3"></div><div><label for="sw-step2">Step</label><input id="sw-step2" type="number" step="any" value="1"></div></div>
<button id="d-run-sweep" class="btn small d-run" type="button">Run sweep</button></div></div>
<div id="d-cmp-out" aria-live="polite"></div></div>
<div class="notice"><p><strong>How the replay works.</strong> Bars are processed in time order with no look-ahead. Stops are checked before targets inside a bar (the cautious assumption). Headline trades can be long or short with simulated leverage and a margin stop. The DEMO session is generated by our server from a fixed seed: an invented token with invented copy-buy and headline events, so results on it say nothing about any real market. Simulated results leave out real-world liquidity, outages, MEV, partial fills and taxes.</p></div>""", "desk.js")

page("pricing/", "Pricing: Free, Pro and Elite | TraderFlo", "Free plan available now. Pro and Elite add higher limits, more backtest strategies and advanced journal analytics.",
 f"""<h1>Pricing</h1>
<p class="lead">Start free, no card needed. Paid plans raise limits; they never unlock "signals".</p>
<p><span class="toggle" role="group" aria-label="Billing period"><button type="button" data-interval="month" aria-pressed="true">Monthly</button><button type="button" data-interval="year" aria-pressed="false">Yearly</button></span></p>
<p id="billing-note" class="notice" aria-live="polite"></p>
<div class="grid g3">
<div class="card plan"><h2>Free</h2><p class="price">$0</p><ul class="check"><li>Risk calculator, unlimited</li><li>Live charts and screeners</li><li>10 watchlist symbols</li><li>Journal: 30 new trades / month, basic stats</li><li>3 backtests / day, SMA crossover, 1,000 bars</li><li>Strategy Desk: 1 saved rule set, 6 rule types, DEMO replay</li><li>CSV import and export</li></ul><a class="btn" href="../account/#signup">Create free account</a></div>
<div class="card plan featured"><h2>Pro</h2><p class="price" id="price-pro">Price coming soon</p><ul class="check"><li>Everything in Free</li><li>100 watchlist symbols</li><li>Unlimited journal trades</li><li>Advanced analytics: expectancy, profit factor, R, drawdown, by setup / symbol / weekday</li><li>50 backtests / day, 5,000 bars</li><li>SMA, EMA, RSI and Donchian strategies</li><li>Strategy Desk: 10 rule sets, all 8 rule types, replay your own CSV</li></ul><button id="buy-pro" class="btn" type="button" disabled>Coming soon</button></div>
<div class="card plan"><h2>Elite</h2><p class="price" id="price-elite">Price coming soon</p><ul class="check"><li>Everything in Pro</li><li>500 watchlist symbols</li><li>300 backtests / day, 20,000 bars</li><li>Parameter sweeps up to 100 combinations</li><li>Strategy Desk: unlimited rule sets, rule-value sweeps, compare up to 5 rule sets</li></ul><button id="buy-elite" class="btn" type="button" disabled>Coming soon</button></div>
</div>
<p id="p-msg" class="msg" role="status" aria-live="polite"></p>
<h2>Compare plans</h2>
{TIERS_TABLE}
<h2>Billing terms</h2>
<p>Paid plans will be billed by Stripe as recurring subscriptions, monthly or yearly, and can be cancelled any time from your Account page; access continues to the end of the paid period. TraderFlo never sees your card number.</p>""", "pricing.js")

page("account/", "Account | TraderFlo", "Sign up, sign in and manage your TraderFlo plan and data.",
 """<h1>Account</h1>
<p id="a-msg" class="msg" role="status" aria-live="polite"></p>
<div id="a-out" class="grid g2">
<form id="su-form" class="card" aria-labelledby="su-h"><h2 id="su-h">Create a free account</h2>
<p><label for="su-email">Email</label><input id="su-email" name="email" type="email" autocomplete="email" required></p>
<p><label for="su-pass">Password (at least 10 characters)</label><input id="su-pass" name="password" type="password" autocomplete="new-password" minlength="10" required></p>
<p><input id="su-agree" name="agree" type="checkbox" required> <label for="su-agree" class="inline">I accept the <a href="../terms/">Terms</a> and <a href="../risk/">Risk Disclosure</a> and have read the <a href="../privacy/">Privacy Policy</a>.</label></p>
<button class="btn" type="submit">Create account</button>
<p class="muted">We send one confirmation email. After you click its link, come back here and sign in.</p>
</form>
<form id="si-form" class="card" aria-labelledby="si-h"><h2 id="si-h">Sign in</h2>
<p><label for="si-email">Email</label><input id="si-email" name="email" type="email" autocomplete="email" required></p>
<p><label for="si-pass">Password</label><input id="si-pass" name="password" type="password" autocomplete="current-password" required></p>
<button class="btn" type="submit">Sign in</button> <button id="reset" class="btn secondary" type="button">Forgot password</button>
</form>
</div>
<div id="a-in" class="hidden">
<div class="card"><h2>Your plan</h2>
<p>Signed in as <strong id="a-email"></strong>. Plan: <span class="badge" id="a-tier"></span></p>
<ul id="a-limits"></ul>
<p><a class="btn" href="../pricing/">See plans</a> <button id="a-manage" class="btn secondary hidden" type="button">Manage billing</button> <button id="signout" class="btn secondary" type="button">Sign out</button></p>
</div>
<div class="card"><h2>Your data</h2>
<p>Export your journal as CSV from the <a href="../journal/">Journal</a> page. Deleting your account permanently removes your profile, watchlist, journal, saved rule sets and backtest and replay history.</p>
<button id="delete" class="btn danger" type="button">Delete my account and data</button>
</div>
</div>""", "account.js")

page("risk/", "Risk disclosure | TraderFlo", "Trading involves substantial risk of loss. TraderFlo is educational software, not financial advice.",
 """<h1>Risk disclosure</h1>
<p><strong>Last updated: December 9, 2026.</strong></p>
<p>Trading and investing in stocks, options, futures, forex and crypto-assets involves substantial risk of loss and is not suitable for everyone. You can lose some or all of the money you invest, and with leverage, margin, short selling or derivatives you can lose more than your initial deposit.</p>
<h2>Educational tools only</h2>
<p>TraderFlo provides calculators, a journal, a backtester and third-party market widgets for education and record-keeping. Nothing on TraderFlo is investment, financial, legal or tax advice, a recommendation, or an offer or solicitation to buy or sell any instrument. TraderFlo does not provide buy or sell signals and does not know your financial situation, objectives or risk tolerance. Consider speaking with a licensed professional before you trade.</p>
<h2>Hypothetical and past results</h2>
<p>Backtest results are hypothetical. They are produced with the benefit of hindsight, on data you supply, and do not account for slippage, spreads, market impact, liquidity, taxes, borrowing costs, outages or the emotional pressure of real trading. Past performance, whether actual or hypothetical, does not guarantee future results. Parameter sweeps in particular can find settings that fit past noise and fail on new data.</p>
<h2>Strategy Desk and high-risk instruments</h2>
<p>The Strategy Desk is a paper simulator. It never connects to a broker, exchange or wallet and never places orders. Its DEMO session is invented data. Copy-trading, newly launched tokens ("memecoins") and leveraged products are extremely high risk: prices can gap through stops, liquidity can disappear, and leverage can wipe out your whole margin in minutes. The "aggressive example" preset exists to show how quickly such rules can lose money; it is not a recommendation.</p>
<h2>Market data</h2>
<p>Charts, quotes and screeners are provided by TradingView through its free widgets. Some quotes are delayed, and data can be inaccurate or interrupted. Always confirm prices with your broker before acting.</p>
<h2>No guarantee</h2>
<p>TraderFlo makes no promise of profit, performance or any particular result, and no testimonial, user count or win rate is offered as evidence of results.</p>""")

page("terms/", "Terms of use | TraderFlo", "Terms for using TraderFlo's free and paid trading tools.",
 """<h1>Terms of use</h1>
<p><strong>Last updated: December 9, 2026.</strong></p>
<p>These terms govern your use of TraderFlo (the "Service"), available at yarosim.github.io/traderflo. By creating an account or using the Service you agree to them. If you do not agree, do not use the Service.</p>
<h2>1. What the Service is</h2>
<p>TraderFlo is software for education and record-keeping: a position-size calculator, a trade journal, a backtester, a paper-only Strategy Desk simulator and embedded third-party market widgets. TraderFlo is not a broker-dealer, investment adviser, commodity trading adviser, exchange or money transmitter. It does not hold funds, place orders or give personalised advice. See the <a href="../risk/">Risk Disclosure</a>, which forms part of these terms.</p>
<h2>2. Not advice; no guarantee</h2>
<p>All content, calculations and results are general information. You are solely responsible for your trading decisions and their outcomes. The Service is provided "as is" and "as available", without warranties of any kind, express or implied, including accuracy, fitness for a particular purpose and non-infringement. We do not guarantee any profit, performance or result, or that the Service will be uninterrupted or error-free.</p>
<h2>3. Accounts</h2>
<p>You must be at least 18 and able to form a binding contract. Keep your password secret; you are responsible for activity on your account. One person per account.</p>
<h2>4. Plans, billing and cancellation</h2>
<p>The Free plan costs nothing. Paid plans (Pro, Elite), when available, are recurring subscriptions billed in advance through Stripe, monthly or yearly, at the price shown at checkout. You can cancel any time from your Account page; your plan stays active until the end of the period you paid for and then reverts to Free. Except where the law requires otherwise, payments are non-refundable. We may change prices for future billing periods with at least 30 days' notice. Plan limits are described on the <a href="../pricing/">Pricing</a> page and may be adjusted; we will not reduce the limits of a paid period you have already paid for.</p>
<h2>5. Acceptable use</h2>
<p>Do not misuse the Service: no attempts to access other users' data, bypass plan limits, overload or scan our systems, reverse-engineer protections, upload malware or data you have no right to use, or use the Service for anything unlawful. We may suspend accounts that do.</p>
<h2>6. Your content</h2>
<p>You own the trades, notes and data you enter or upload. You give us permission to store and process it only to run the Service for you. You can export or delete it at any time.</p>
<h2>7. Third-party services</h2>
<p>Market widgets are provided by TradingView under its own terms. Accounts are hosted by Supabase, payments by Stripe and our API by Cloudflare. We are not responsible for third-party services.</p>
<h2>8. Limitation of liability</h2>
<p>To the fullest extent permitted by law, TraderFlo and its operator are not liable for any trading losses or for indirect, incidental, special, consequential or punitive damages, or lost profits, arising from your use of the Service. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim, or US$50 if you paid nothing.</p>
<h2>9. Changes and termination</h2>
<p>We may update these terms; the date above shows the latest version, and material changes will be announced on the site. You may stop using the Service and delete your account at any time.</p>
<h2>10. Contact</h2>
<p>Security issues: <a href="https://github.com/yarosim/traderflo/security/advisories/new" rel="noopener">report privately on GitHub</a>.</p>""")

page("privacy/", "Privacy policy | TraderFlo", "What TraderFlo collects, why, and how to delete it.",
 """<h1>Privacy policy</h1>
<p><strong>Last updated: December 9, 2026.</strong></p>
<h2>What we collect</h2>
<ul><li><strong>Account:</strong> your email address and a hashed password (handled by Supabase Auth).</li>
<li><strong>Your content:</strong> watchlist symbols, journal trades and notes, and a log of backtest and Strategy Desk replay runs (strategy or rule types, number of bars, time) used to enforce plan limits, and the Strategy Desk rule sets you save. Price data you upload for a backtest or replay is processed in memory and is not stored.</li>
<li><strong>Billing (paid plans only):</strong> Stripe customer and subscription IDs and status. Card details go directly to Stripe; we never see them.</li>
<li><strong>Local calculations:</strong> the risk calculator runs entirely in your browser and sends nothing.</li></ul>
<p>We do not use advertising trackers or analytics cookies, and we do not sell or share your personal data. Supabase stores your sign-in session in your browser's local storage.</p>
<h2>Why we use it</h2>
<p>To provide your account, keep your data private to you, enforce plan limits and process subscriptions.</p>
<h2>Who processes it</h2>
<p>Supabase (accounts and database, United States), Cloudflare (API), Stripe (payments) and GitHub Pages (website hosting). Embedded TradingView widgets load from TradingView, which may set its own cookies under its privacy policy.</p>
<h2>Security</h2>
<p>Every user table is protected by row-level security, so each account can read and change only its own rows. Traffic is encrypted with HTTPS.</p>
<h2>Your choices</h2>
<p>Export your journal as CSV at any time. Delete your account and all associated data from the Account page; deletion is immediate and permanent (Stripe keeps its own payment records as the law requires).</p>
<h2>Children</h2>
<p>TraderFlo is not intended for anyone under 18.</p>
<h2>Changes</h2>
<p>We will post any changes here and update the date above.</p>""")

page("404", "Page not found | TraderFlo", "The page you were looking for is not here.",
 """<h1>Page not found</h1><p>That page does not exist. Try the <a href="/traderflo/">home page</a>.</p>""")
print("built")
