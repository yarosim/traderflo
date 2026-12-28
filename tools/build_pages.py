#!/usr/bin/env python3
"""Builds TraderFlo's static HTML pages (shared header, footer, CSP, risk banner). Run: python3 tools/build_pages.py"""
import os, html, json
END = "<" + "/scr" + "ipt>"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://yarosim.github.io/traderflo/"
OG_IMAGE = SITE + "assets/og.png"
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; "
       "connect-src 'self' https://jalyoqhfvjgkdpplxfbn.supabase.co https://traderflo-api.yarosimpro.workers.dev; "
       "frame-src https://www.tradingview-widget.com; form-action 'self'; object-src 'none'; base-uri 'self'; upgrade-insecure-requests")
NAV = [("", "Home"), ("markets/", "Markets"), ("watchlist/", "Watchlist"), ("calculator/", "Risk calculator"),
       ("journal/", "Journal"), ("backtest/", "Backtester"), ("desk/", "Strategy Desk"), ("guides/", "Guides"), ("pricing/", "Pricing")]
RISK = ("<strong>Educational tools, not financial advice.</strong> Trading involves risk of loss, including more than you invest with leverage. "
        "Past or hypothetical results do not guarantee future results.")
# Cross-links leave this site. Campaign key is the destination slug. Own-site links stay relative.
CROSS_MONEY = "https://yarosim.github.io/moneywisemastery/?utm_source=traderflo&amp;utm_medium=crosslink&amp;utm_campaign=moneywisemastery"
CROSS_DESK = "https://yarosim.github.io/yarosecurity/tradebpt/?utm_source=traderflo&amp;utm_medium=crosslink&amp;utm_campaign=tradebpt"
YOUTUBE = "https://www.youtube.com/channel/UCG0wUIktaCNZHiW7i0RwU9Q"
CRUMB_NAMES = {
    "markets/": "Markets", "watchlist/": "Watchlist", "calculator/": "Risk calculator",
    "journal/": "Journal", "backtest/": "Backtester", "desk/": "Strategy Desk",
    "guides/": "Guides", "pricing/": "Pricing", "account/": "Account",
    "terms/": "Terms", "privacy/": "Privacy", "risk/": "Risk disclosure",
}
SITEMAP = []
LASTMOD = "2026-12-28"
AUTH_PATHS = {"watchlist/", "journal/", "backtest/", "desk/", "pricing/", "account/"}

def esc(s):
    return html.escape(s, quote=True)

def ld_script(objs):
    if not objs:
        return ""
    raw = json.dumps({"@context": "https://schema.org", "@graph": objs}, ensure_ascii=True, separators=(",", ":"))
    raw = raw.replace("<", "\\u003c")
    return '<script type="application/ld+json">' + raw + END

def ld_app(name, desc, url):
    return {"@type": "SoftwareApplication", "name": name, "applicationCategory": "FinanceApplication",
            "operatingSystem": "Web", "description": desc, "url": url,
            "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"}}

def ld_faq(pairs):
    return {"@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in pairs]}

def ld_crumbs(crumbs):
    items = []
    for i, (name, url) in enumerate(crumbs, 1):
        item = {"@type": "ListItem", "position": i, "name": name}
        if url:
            item["item"] = url
        items.append(item)
    return {"@type": "BreadcrumbList", "itemListElement": items}

def faq_html(pairs):
    parts = ["<h2>Questions</h2>"]
    for q, a in pairs:
        parts.append("<h3>" + html.escape(q) + "</h3><p>" + html.escape(a) + "</p>")
    return "\n".join(parts)

def hero_cta(base):
    return ('<p class="cta-row"><a class="btn" href="%scalculator/">Position-size calculator</a> '
            '<a class="text-link" href="%spricing/">See Free plan works today</a></p>'
            '<p class="muted cta-micro">Educational tools, not financial advice.</p>') % (base, base)

def tool_cta(base):
    return ('<p class="cta-row"><a class="btn" href="%scalculator/#calc">Try the calculator (no sign-up)</a></p>'
            '<p class="muted cta-micro">Educational tools, not financial advice.</p>') % base

def mid_cta(base):
    return ('<aside class="card cta-mid"><h2>Position-size calculator</h2>'
            '<p>Size every position from your stop, in your browser, before you risk money.</p>'
            '<p><a class="btn" href="%scalculator/">Position-size calculator</a></p>'
            '<p class="muted">Educational tools, not financial advice.</p></aside>') % base

def crumb_nav(base, crumbs):
    bits = []
    for name, rel in crumbs:
        if rel is None:
            bits.append('<span aria-current="page">' + html.escape(name) + "</span>")
        else:
            href = base if rel == "" else base + rel
            bits.append('<a href="%s">%s</a>' % (href, html.escape(name)))
    return '<nav class="crumbs" aria-label="Breadcrumb">' + ' <span aria-hidden="true">/</span> '.join(bits) + "</nav>"

def page(path, title, desc, body, script=None, crumbs=None, ld_extra=None, faqs=None, mid=True):
    depth = path.count("/")
    base = "../" * depth if depth else "./"
    if path == "404":
        base = "/traderflo/"
    if crumbs is None and path in CRUMB_NAMES:
        crumbs = [("Home", ""), (CRUMB_NAMES[path], None)]
    current = lambda p: p == path or (p == "guides/" and path.startswith("guides/"))
    nav = "".join('<a href="%s%s"%s>%s</a>' % (base, p, ' aria-current="page"' if current(p) else "", n) for p, n in NAV)
    needs_auth = path in AUTH_PATHS
    if needs_auth:
        scripts = '<script src="%sassets/js/vendor/supabase-2.120.0.js" defer>%s\n<script type="module" src="%sassets/js/core.js">%s' % (base, END, base, END)
    else:
        scripts = ''
    if script:
        scripts += ('\n' if scripts else '') + '<script type="module" src="%sassets/js/%s">%s' % (base, script, END)
    scripts += '\n<script src="%sassets/js/utm.js" defer>%s' % (base, END)
    graph = list(ld_extra or [])
    if crumbs:
        abs_crumbs = []
        for name, rel in crumbs:
            abs_crumbs.append((name, None if rel is None else SITE + rel))
        graph.append(ld_crumbs(abs_crumbs))
        body = crumb_nav(base, crumbs) + "\n" + body
    if mid and path != "404":
        body += "\n" + mid_cta(base)
    if faqs:
        body += "\n" + faq_html(faqs)
        graph.append(ld_faq(faqs))
    canonical = SITE + path
    doc = f"""<!doctype html>
<html lang="en" data-base="{base}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="TraderFlo">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{OG_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="TraderFlo: free position-size calculator, journal, and backtester">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{OG_IMAGE}">
<meta name="twitter:image:alt" content="TraderFlo: free position-size calculator, journal, and backtester">
<meta name="theme-color" content="#0b1220">
<!-- Analytics is not enabled. A provider snippet needs a signup Simon has not made. Do not add a third-party script: CSP script-src is 'self', and external scripts must carry SRI. -->
<link rel="icon" href="{base}favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="{base}assets/css/style.css">
{ld_script(graph)}
{scripts}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap">
<a class="brand" href="{base}">Trader<span>Flo</span></a>
<nav class="main" aria-label="Main">{nav}</nav>
<div id="authbox" aria-live="polite"><a href="{base}account/">Sign in</a> <a href="{base}account/#signup" class="btn small">Start free</a></div>
</div></header>
<aside class="risk" aria-label="Risk disclosure"><div class="wrap">{RISK} <a href="{base}risk/">Risk disclosure</a></div></aside>
<main id="main"><div class="wrap">
{body}
</div></main>
<footer class="site"><div class="wrap">
<h2>Related free tools</h2>
<ul>
<li><a href="{CROSS_MONEY}">Money Moves Workbook</a> — a car true-cost calculator and budget worksheet. Educational, not financial advice.</li>
<li><a href="{CROSS_DESK}">Yaro Security paper desk</a> — a separate on-device paper desk and calculators. Not this site's plans.</li>
</ul>
<p>{RISK}</p>
<p>TraderFlo provides software tools for education and record-keeping. Nothing here is a recommendation to buy or sell any security, currency, commodity or crypto-asset. TraderFlo is not a broker, investment adviser or exchange, and does not execute trades.</p>
<p>Charts, quotes and screeners are free widgets by <a href="https://www.tradingview.com/" rel="noopener nofollow">TradingView</a>; some exchanges' quotes are delayed. Backtests run only on data you supply or on labelled synthetic demo data.</p>
<p><a href="{base}terms/">Terms</a> · <a href="{base}privacy/">Privacy</a> · <a href="{base}risk/">Risk disclosure</a> · <a href="{base}pricing/">Pricing</a> · <a href="{base}guides/">Guides</a> · <a href="https://github.com/yarosim/traderflo/security/advisories/new" rel="noopener">Report a security issue</a></p>
<p>&copy; 2026 TraderFlo. Built with AI assistance and reviewed for accuracy.</p>
</div></footer>
<div id="cta-bar" class="cta-bar" hidden>
<div class="wrap"><a class="btn" href="{base}calculator/#calc">Position-size calculator</a> <span class="cta-note">Educational tools, not financial advice.</span></div>
</div>
</body>
</html>
"""
    out = os.path.join(ROOT, path, "index.html") if path else os.path.join(ROOT, "index.html")
    if path == "404":
        out = os.path.join(ROOT, "404.html")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w") as f:
        f.write(doc)
    if path != "404":
        SITEMAP.append(path)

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

HOME_TITLE = "TraderFlo: Free Position-Size Calculator, Journal & Backtester"
HOME_DESC = "Free educational trading tools: size every position from your stop, log trades with R-multiples, backtest simple rules on your own data. Paper-only."
page("", HOME_TITLE, HOME_DESC,
 f"""<h1>Plan the risk. Log the trade. Test the idea.</h1>
<p class="lead">TraderFlo is a free toolkit for self-directed traders: size every position from your stop, keep an honest trade journal, and backtest simple rules on your own data before risking money.</p>
{hero_cta("./")}
<div class="notice"><p><strong>Which TraderFlo page is this?</strong> This site is the free educational toolkit: calculator, journal, backtester, and paper Strategy Desk. Pro and Elite here are not open yet, so this page does not send you to a paid checkout. A separate page, the <a href="{CROSS_DESK}">Yaro Security paper desk</a>, also uses the TraderFlo name. It is a different product. The canonical URL of this toolkit is this site.</p></div>
<div id="tape" data-h="h-tape" aria-label="Market ticker"></div>
<h2>What you can do today</h2>
<div class="grid g3">
<div class="card"><h3>Position-size calculator</h3><p>Shares, coins, forex lots or futures contracts from your account size, risk % and stop distance, with reward-to-risk and margin.</p><a href="calculator/">Open the calculator</a></div>
<div class="card"><h3>Trade journal</h3><p>Log entries, stops, exits and fees. TraderFlo works out P&amp;L, R-multiples, win rate and averages. Import or export CSV any time.</p><a href="journal/">Open the journal</a></div>
<div class="card"><h3>Backtester</h3><p>Test SMA crossover (and on paid plans EMA, RSI and breakout rules) on a CSV of your own price data. No look-ahead: signals fill at the next bar's open, with commission and slippage. Results show gross versus net.</p><a href="backtest/">Open the backtester</a></div>
<div class="card"><h3>Strategy Desk (paper only)</h3><p>Write entry and exit rules as cards, then replay them minute by minute on a labelled DEMO session or your own CSV. See every paper order, every skipped entry and why.</p><a href="desk/">Open the Strategy Desk</a></div>
<div class="card"><h3>Live markets</h3><p>Interactive charts and screeners for US stocks, ETFs, forex and crypto, from TradingView's free widgets.</p><a href="markets/">Open markets</a></div>
<div class="card"><h3>Watchlist</h3><p>Save the symbols you follow and see live quotes in one place.</p><a href="watchlist/">Open the watchlist</a></div>
<div class="card"><h3>Your data stays yours</h3><p>Each account only ever sees its own rows. Export everything as CSV, or delete your account and data in one click.</p><a href="privacy/">Privacy</a></div>
</div>
<h2>Guides</h2>
<ul class="guide-list">
<li><a href="guides/position-size-calculator/">Position size for stocks, forex, and crypto</a> — the arithmetic behind the free calculator.</li>
<li><a href="guides/trading-journal-r-multiple/">Trading journal fields and R-multiples</a> — what to log, and how R is calculated.</li>
<li><a href="guides/sma-crossover-backtest/">SMA crossover backtest</a> — next-bar fills, fees, and no look-ahead.</li>
<li><a href="guides/risk-per-trade/">How much to risk per trade</a> — losing streaks and a risk-of-ruin model.</li>
<li><a href="guides/paper-trading-desk/">Paper trading Strategy Desk</a> — what the replay does and does not do.</li>
</ul>
{mid_cta("./")}
<h2>Plans</h2>
<p>Free works fully today. Pro and Elite raise the limits and add advanced analytics; they open soon. This page does not offer a paid checkout.</p>
{TIERS_TABLE}
<p><a href="pricing/">See pricing</a></p>
<div class="notice"><p><strong>No signals, no promises.</strong> TraderFlo never tells you what to buy or sell and makes no claims about profits. Backtest results are hypothetical. They can include the commission and slippage you type, and they still leave out taxes and liquidity.</p></div>""", "home.js", mid=False, ld_extra=[
    {"@type": "WebSite", "name": "TraderFlo", "url": SITE, "description": HOME_DESC,
     "publisher": {"@id": SITE + "#org"}},
    {"@type": "Organization", "@id": SITE + "#org", "name": "TraderFlo", "url": SITE,
     "logo": SITE + "favicon.svg", "sameAs": [YOUTUBE]},
    ld_app("TraderFlo", HOME_DESC, SITE),
])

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

CALC_FAQ = [
 ("Does the position-size calculator need an account?",
  "No. It runs in your browser and does not send what you type to a server."),
 ("Which markets can it size?",
  "Stocks and ETFs in shares, crypto rounded down to the decimal places you set, forex in lots from pip size and lot units, and futures in contracts from the point value you enter."),
 ("How is the size worked out?",
  "Dollar risk is your account balance times the risk percent. Size is that dollar risk divided by the stop distance plus any optional round-trip fees and slippage. The result is rounded down."),
 ("Is the result financial advice or a promise of profit?",
  "No. It is educational arithmetic. It does not tell you whether to take a trade. Check your broker's contract size, fees, and margin rules before you trade. Trading can lose money, including more than you deposit if you use leverage."),
]
page("calculator/", "Position-size and risk calculator | TraderFlo", "Free position-size calculator for stocks, crypto, forex lots and futures contracts, from account size, risk % and stop.",
 """<h1>Position-size and risk calculator</h1>
<p class="lead">Size a trade from the most you are willing to lose. Works without an account. Nothing you type leaves your browser.</p>
<p class="sim-label"><strong>Simulated, not financial advice.</strong> This calculator is educational arithmetic. It does not place orders.</p>
""" + tool_cta("../") + """
<p>The longer explanation, with a worked example for stocks, forex, and crypto, is in the <a href="../guides/position-size-calculator/">position-size guide</a>.</p>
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
<div><label for="c-costs">Fees + slippage, round trip (% of entry, optional)</label><input id="c-costs" type="number" inputmode="decimal" min="0" step="any" value="0"></div>
</div>
<p class="muted">Leave fees + slippage at 0 to size from the stop alone. A value of 1 means 1% of the entry notional for the whole round trip. Break-even move is that same percent: the price has to move that far just to cover the costs you typed. Simulated, not financial advice.</p>
<div class="row hidden" data-for="crypto"><div><label for="c-decimals">Decimal places allowed by your exchange</label><input id="c-decimals" type="number" min="0" max="8" step="1" value="4"></div></div>
<div class="row hidden" data-for="forex">
<div><label for="c-pip">Pip size (0.0001; 0.01 for JPY pairs)</label><input id="c-pip" type="number" step="any" value="0.0001"></div>
<div><label for="c-lot">Units per standard lot</label><input id="c-lot" type="number" step="any" value="100000"></div>
<div><label for="c-conv">Quote-to-account currency rate (1 if quote is your currency)</label><input id="c-conv" type="number" step="any" value="1"></div>
</div>
<div class="row hidden" data-for="futures"><div><label for="c-pointvalue">Point value per contract (e.g. ES 50, NQ 20, CL 1000)</label><input id="c-pointvalue" type="number" step="any" value="50"></div></div>
<button class="btn" type="submit">Calculate</button>
</form>
<h2>Result</h2>
<div id="calc-out" aria-live="polite"></div>
<p class="muted">Sizes are rounded down. Check your broker's contract specs, minimum order size, fees and margin rules before trading.</p>""", "calculator.js",
 faqs=CALC_FAQ, ld_extra=[ld_app("TraderFlo position-size calculator", "Free position-size calculator for stocks, crypto, forex lots and futures contracts, from account size, risk percent, and stop.", SITE + "calculator/")])

page("journal/", "Trade journal with P&L stats | TraderFlo", "Log trades, track P&L, R-multiples and win rate. Free plan: 30 new trades per month. CSV import and export.",
 """<h1>Trade journal</h1>
<p class="sim-label"><strong>Simulated, not financial advice.</strong> The journal records trades you type. It does not connect to a broker.</p>
""" + tool_cta("../") + """
<p>What each field means, and how an R-multiple is calculated from entry, stop, and exit, is in the <a href="../guides/trading-journal-r-multiple/">journal and R-multiple guide</a>.</p>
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
<div><label for="j-fees">Other fees (account currency)</label><input id="j-fees" name="fees" type="number" step="any" min="0" value="0"></div>
</div>
<div class="row">
<div><label for="j-commission-pct">Commission per side (%)</label><input id="j-commission-pct" name="commission_pct" type="number" step="any" min="0" value="0.10"></div>
<div><label for="j-commission-fixed">Fixed commission per side</label><input id="j-commission-fixed" name="commission_fixed" type="number" step="any" min="0" value="0"></div>
<div><label for="j-slippage-pct">Slippage per side (%)</label><input id="j-slippage-pct" name="slippage_pct" type="number" step="any" min="0" value="0.05"></div>
</div>
<p class="muted">Defaults are assumptions: 0.10% commission per side (Binance Regular User spot schedule), 0 fixed commission, and 0.05% slippage per side as a placeholder. Replace them with your own costs. Stored P&amp;L is net of these costs plus other fees.</p>
<p><button id="j-fill-costs" class="btn small secondary" type="button">Estimate costs for this row</button></p>
<p id="j-cost-preview" class="muted" aria-live="polite"></p>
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

BT_DESC = "Backtest SMA, EMA, RSI and breakout rules on your own CSV price data. No look-ahead. Commission and slippage included. Hypothetical results only."
BT_FAQ = [
 ("Does the SMA crossover test look ahead?",
  "No. The signal is read at a bar's close and the fill is the next bar's open."),
 ("Are fees included?",
  "Yes. You set commission per side as a percent, an optional fixed commission per side, and slippage per side as a percent. Results show gross return, net return, cost drag, and the number of trades."),
 ("What price data does the backtest use?",
  "Only the CSV you upload or paste, or a labelled synthetic demo. TraderFlo does not supply a history of market prices."),
 ("Do the results predict what you will make?",
  "No. Results are hypothetical. They still leave out taxes, borrowing costs, and liquidity, and a rule that fit past bars can fail on new ones. This is not a recommendation to trade."),
]
page("backtest/", "Strategy backtester | TraderFlo", BT_DESC,
 """<h1>Backtester</h1>
<p class="lead">Test a simple long-only rule on daily or intraday bars you supply as CSV (columns: date, open, high, low, close). Signals are taken at a bar's close and filled at the next bar's open, with your commission and slippage.</p>
<p class="sim-label"><strong>Simulated, not financial advice.</strong> Backtest output is hypothetical. It is not a live order and not a forecast.</p>
""" + tool_cta("../") + """
<p>How the SMA crossover fill and the fee work is written out in the <a href="../guides/sma-crossover-backtest/">SMA crossover guide</a>.</p>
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
<div><label for="bt-commission">Commission per side (%)</label><input id="bt-commission" type="number" min="0" max="5" step="any" value="0.10"></div>
<div><label for="bt-fixed">Fixed commission per side</label><input id="bt-fixed" type="number" min="0" step="any" value="0"></div>
<div><label for="bt-slip">Slippage per side (%)</label><input id="bt-slip" type="number" min="0" max="5" step="any" value="0.05"></div>
<div><label for="bt-equity">Example start equity (for fixed commission)</label><input id="bt-equity" type="number" min="1" step="any" value="10000"></div></div>
<p class="muted">Defaults are documented assumptions, not your broker's schedule: 0.10% commission per side, 0 fixed commission, 0.05% slippage per side, and 10,000 example equity used only to apply a fixed dollar commission. The existing 10 basis-point fee is the same 0.10% commission.</p>
<div id="bt-params" class="row"></div>
<p><input id="bt-sweep" type="checkbox"> <label for="bt-sweep" class="inline">Parameter sweep (Elite, up to 100 combinations)</label></p>
<div id="bt-sweep-fields" class="row hidden"></div>
<button id="bt-run" class="btn" type="submit">Run backtest</button>
</form>
</div>
<p id="bt-msg" class="msg" role="status" aria-live="polite"></p>
<div id="bt-out" aria-live="polite"></div>
<div class="notice"><p><strong>Hypothetical results.</strong> Backtests apply the commission and slippage you type, then still ignore taxes, borrowing costs and liquidity. Fills start from the next open and are then moved by slippage. A rule that worked on past data may not work in the future. Simulated, not financial advice.</p></div>""", "backtest.js",
 faqs=BT_FAQ, ld_extra=[ld_app("TraderFlo backtester", BT_DESC, SITE + "backtest/")])

DESK_DESC = "Build copy-trigger, stop, take-profit, trailing and headline rules, then replay them on DEMO data or your own CSV. Paper simulation only."
page("desk/", "Strategy Desk: rule builder and paper replay | TraderFlo", DESK_DESC,
 """<h1>Strategy Desk</h1>
<div class="desk-warn" role="note"><p><strong>SIMULATED AND EDUCATIONAL ONLY.</strong> Every number on this desk comes from a paper replay of a labelled DEMO session or a CSV you supply. Nothing is sent to a broker, exchange or wallet, and no real order is ever placed. Past or simulated results do not predict future results. Copy-trading, new tokens and leveraged instruments are high-risk and can lose all of your money quickly. This is not a signal or advice.</p></div>
<p class="lead">Write your entry and exit rules as cards, replay them minute by minute, and see every paper order and every skipped entry with the reason it was skipped.</p>
""" + tool_cta("../") + """
<p>A plain-language tour of the paper replay is in the <a href="../guides/paper-trading-desk/">Strategy Desk guide</a>.</p>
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
<div class="notice"><p><strong>How the replay works.</strong> Bars are processed in time order with no look-ahead. Stops are checked before targets inside a bar (the cautious assumption). Headline trades can be long or short with simulated leverage and a margin stop. The DEMO session is generated by our server from a fixed seed: an invented token with invented copy-buy and headline events, so results on it say nothing about any real market. Simulated results leave out real-world liquidity, outages, MEV, partial fills and taxes.</p></div>""", "desk.js",
 ld_extra=[ld_app("TraderFlo Strategy Desk", DESK_DESC, SITE + "desk/")])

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
<p>Backtest results are hypothetical. They are produced with the benefit of hindsight, on data you supply. The backtester can apply the commission and slippage you type. It still does not account for market impact, liquidity, taxes, borrowing costs, outages or the emotional pressure of real trading. Past performance, whether actual or hypothetical, does not guarantee future results. Parameter sweeps in particular can find settings that fit past noise and fail on new data.</p>
<h2>Strategy Desk and high-risk instruments</h2>
<p>The Strategy Desk is a paper simulator. It never connects to a broker, exchange or wallet and never places orders. Its DEMO session is invented data. Copy-trading, newly launched tokens ("memecoins") and leveraged products are extremely high risk: prices can gap through stops, liquidity can disappear, and leverage can wipe out your whole margin in minutes. The "aggressive example" preset exists to show how quickly such rules can lose money; it is not a recommendation.</p>
<h2>Market data</h2>
<p>Charts, quotes and screeners are provided by TradingView through its free widgets. Some quotes are delayed, and data can be inaccurate or interrupted. Always confirm prices with your broker before acting.</p>
<h2>No guarantee</h2>
<p>TraderFlo makes no promise of profit, performance or any particular result, and no testimonial, user count or win rate is offered as evidence of results.</p>
<p>For the arithmetic of a risk percent and a simplified risk-of-ruin model, see <a href="../guides/risk-per-trade/">how much to risk per trade</a>. That page is educational, not a forecast and not financial advice.</p>""")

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
<p>If a link to this site includes campaign parameters (names starting with utm_), the page stores those parameters and the referring address in this tab's session storage and copies them into hidden fields on forms. That storage is cleared when the tab closes. It is not a cookie, and no analytics service is running.</p>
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
 """<h1>Page not found</h1><p>That page does not exist. Try the <a href="/traderflo/">home page</a>.</p>""", mid=False)

def guide(slug, crumb, title, desc, body, faqs):
    page("guides/" + slug + "/", title, desc, body,
         crumbs=[("Home", ""), ("Guides", "guides/"), (crumb, None)], faqs=faqs, mid=False)

G = "../../"
page("guides/", "Trading guides: size, journal, backtest, and risk | TraderFlo",
 "Plain-language guides to position size, R-multiples, an SMA backtest, risk per trade, and the paper Strategy Desk. Educational, not financial advice.",
 """<h1>Guides</h1>
<p class="lead">These pages explain how the free tools work. They are educational. They are not financial advice, and they do not report anyone's results.</p>
""" + hero_cta("../") + """
<ul class="guide-list">
<li><a href="position-size-calculator/">Position size for stocks, forex, and crypto</a> — dollar risk, stop distance, and rounding down.</li>
<li><a href="trading-journal-r-multiple/">Trading journal template and R-multiples</a> — the fields the journal stores, and the R formula.</li>
<li><a href="sma-crossover-backtest/">SMA crossover backtest with fees</a> — next-bar fills and no look-ahead.</li>
<li><a href="risk-per-trade/">How much to risk per trade</a> — losing-streak arithmetic and a risk-of-ruin model.</li>
<li><a href="paper-trading-desk/">Paper trading Strategy Desk</a> — a labelled DEMO replay, not a broker.</li>
</ul>
""" + mid_cta("../"), mid=False)

POS_FAQ = [
 ("Do I need an account to use the calculator?",
  "No. The position-size calculator runs in your browser. Nothing you type is sent to a server."),
 ("Does the calculator include fees?",
  "Only if you type them. The optional fees + slippage field is a round-trip percent of the entry notional. Leave it at 0 to size from the stop alone. Break-even move is that same percent."),
 ("Why is the size rounded down?",
  "So the position risks no more than the dollar amount you set, including any costs you typed. Rounding down can make the actual risk smaller than that amount. You still have to check your broker's minimum size."),
 ("Is a worked example on this page a trade to copy?",
  "No. The numbers are chosen so you can follow the arithmetic. They are not a recommendation to buy or sell anything."),
]
guide("position-size-calculator", "Position size",
 "Position size calculator for stocks, forex, and crypto | TraderFlo",
 "How to size a stock, forex, crypto, or futures position from account size, risk percent, and stop distance. Free calculator, no sign-up. Not financial advice.",
 """<h1>Position size for stocks, forex, and crypto</h1>
<p class="lead">Position size answers one question: if your stop is hit, how large can the position be before the loss passes the amount you chose? The <a href="../../calculator/">free calculator</a> does this in the browser. This page shows the same arithmetic.</p>
""" + tool_cta(G) + """
<p class="muted">Educational tools, not financial advice. A size is not a reason to take a trade.</p>
<h2>Dollar risk comes first</h2>
<p>Pick the percent of the account you are willing to lose if the stop is hit. Dollar risk is account balance times that percent divided by 100. A balance of 10,000 and a risk of 1 percent is 100. The calculator does not choose the percent. The <a href="../risk-per-trade/">risk-per-trade guide</a> is about that choice. It is still not advice.</p>
<p>The loss per unit is the absolute distance between the entry price and the stop price. If those two prices are the same, there is no stop distance and the calculator will not return a size.</p>
""" + mid_cta(G) + """
<h2>Stocks and ETFs</h2>
<p>Shares equal dollar risk divided by the stop distance, rounded down to a whole share. Direction is long when the stop is below the entry, and short when the stop is above it. The formula uses the distance either way.</p>
<p>Worked arithmetic, not a trade idea: balance 10,000, risk 1 percent, so dollar risk is 100. Entry 50, stop 48, distance 2. Shares = floor(100 / 2) = 50. Position value at the entry is 50 times 50, which is 2,500. Actual risk at the stop is 100, before fees. Nothing here says to buy 50 shares of any stock.</p>
<p>Example with costs, still not a trade: same inputs, plus 1 percent round-trip fees and slippage. Cost per share is 0.50. Risk per share is 2.50. Shares = floor(100 / 2.50) = 40. Break-even move is 1 percent. These figures are labelled examples so you can check the calculator.</p>
<h2>Crypto</h2>
<p>The division is the same as for stocks. The size is then rounded down to the number of decimal places the exchange allows, from 0 to 8. You set that number. If the exchange only allows whole coins, a small dollar risk can round to zero. That means the risk budget is smaller than one coin at that stop. Widen the risk percent or use a closer stop only if that stop still matches your plan. The calculator will not invent a fractional coin your exchange rejects.</p>
<h2>Forex</h2>
<p>You enter three extras the stock form does not need: pip size (often 0.0001, and 0.01 for many yen pairs), units per standard lot (often 100,000), and the quote-to-account currency rate (1 when the quote currency is your account currency).</p>
<p>Pip distance is the stop distance divided by pip size. Pip value for one standard lot is pip size times units per lot times the conversion rate. Risk for one lot is pip distance times that pip value. Lots equal dollar risk divided by risk per lot, rounded down to two decimals.</p>
<p>Worked arithmetic, not a pair to trade: entry 1.1000, stop 1.0980, pip size 0.0001, so the stop is 20 pips. Units per lot 100,000 and conversion rate 1, so one pip on one lot is 10 in account currency. Risk per lot is 20 times 10, which is 200. Dollar risk 100 buys floor(100 / 200) to two decimals, which is 0.50 lots. If the quote currency is not your account currency, the conversion rate has to be the real rate you look up. This page does not supply one.</p>
<h2>Futures</h2>
<p>Contracts equal dollar risk divided by (stop distance in points times the point value of one contract), rounded down. You type the point value. The form's placeholder mentions 50, 20, and 1000 only as examples of how contract specs are written. Confirm the spec with your broker. A wrong point value produces a wrong size.</p>
<h2>What the number leaves out</h2>
<ul>
<li>Fees, spread, and slippage, unless you type a round-trip percent into the optional cost field. A real fill can still be worse than that assumption.</li>
<li>Gaps. Price can trade through the stop, especially on the open or in a thin market.</li>
<li>Margin and leverage. The optional leverage field estimates margin as position value divided by leverage. It does not make the trade safer. With leverage you can lose more than you deposit.</li>
<li>Whether the trade is a good idea. The calculator never sees a reason to enter.</li>
</ul>
<p>Open the <a href="../../calculator/#calc">position-size calculator</a>. It does not ask you to sign up. For the journal fields that record the same entry and stop later, see the <a href="../trading-journal-r-multiple/">R-multiple guide</a>.</p>
""", POS_FAQ)

J_FAQ = [
 ("What is an R-multiple?",
  "R is the trade's price move in your favor, divided by the distance from entry to stop. A result of 1 means the exit moved as far as the stop distance. A long that exits at its stop is -1R, before any gap."),
 ("Do fees change R?",
  "No. In this journal, fees are subtracted in the P&L figure and are not part of the R figure. A stop-out can show -1R and a P&L that is slightly worse than the price move because of fees."),
 ("When is R left blank?",
  "When the exit is blank, the stop is blank, or the stop equals the entry. An open trade has no R yet."),
 ("Is the journal a template I can export?",
  "The journal is the template: the fields on this page are the fields it stores. You can export your own rows as CSV after you sign in. This page does not include a downloadable spreadsheet of someone else's trades."),
]
guide("trading-journal-r-multiple", "Journal and R",
 "Trading journal template and R-multiple | TraderFlo",
 "The trade-journal fields TraderFlo stores, and how P&L and R-multiples are calculated from entry, stop, exit, and fees. Not financial advice.",
 """<h1>Trading journal template and R-multiples</h1>
<p class="lead">A journal is a record, not a signal. TraderFlo's <a href="../../journal/">trade journal</a> stores the fields below and calculates P&amp;L and R for you. The free plan allows 30 new trades per month. Only your account can read your rows.</p>
""" + tool_cta(G) + """
<p class="muted">Educational tools, not financial advice. A journal does not improve results by itself.</p>
<h2>Fields to log</h2>
<p>These are the columns the journal actually keeps. Use them as the template. There is no separate file to download.</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="Journal fields"><table>
<thead><tr><th scope="col">Field</th><th scope="col">What to put</th></tr></thead>
<tbody>
<tr><th scope="row">Market</th><td>Stock, ETF, crypto, forex, futures, options, or other.</td></tr>
<tr><th scope="row">Symbol</th><td>The ticker or pair, up to 40 characters.</td></tr>
<tr><th scope="row">Side</th><td>Long or short.</td></tr>
<tr><th scope="row">Quantity</th><td>Shares, coins, lots, or contracts. Must be greater than zero.</td></tr>
<tr><th scope="row">Multiplier</th><td>1 for most stocks. 100 is the usual option contract. Futures use the point value.</td></tr>
<tr><th scope="row">Entry price</th><td>The price you filled at, not the price you hoped for.</td></tr>
<tr><th scope="row">Stop price</th><td>The stop you planned. Required if you want an R-multiple. It can differ from the exit.</td></tr>
<tr><th scope="row">Exit price</th><td>Leave blank while the trade is open.</td></tr>
<tr><th scope="row">Fees and commissions</th><td>Commission per side, optional fixed commission, slippage per side, and any other fees. The journal stores the total and subtracts it in P&amp;L only. Stats show gross P&amp;L, net P&amp;L, total cost drag, and the number of closed trades.</td></tr>
<tr><th scope="row">Opened and closed</th><td>Times. Closed can stay empty on an open trade.</td></tr>
<tr><th scope="row">Setup or tag</th><td>A short label you choose, up to 60 characters, so you can group trades later.</td></tr>
<tr><th scope="row">Notes</th><td>Up to 2,000 characters. Facts you might argue with later: why you entered, whether you moved the stop.</td></tr>
</tbody></table></div>
""" + mid_cta(G) + """
<h2>How P&amp;L is calculated</h2>
<p>For a closed trade, P&amp;L is (exit price minus entry price) times +1 for a long or -1 for a short, times quantity, times multiplier, minus fees. If the exit is blank, P&amp;L is blank. The journal does not mark an open trade to the latest quote.</p>
<p>Example of the arithmetic only: long, entry 100, exit 110, quantity 10, multiplier 1, fees 2. P&amp;L = (110 - 100) times 10 minus 2, which is 98. This is not a result from a real account.</p>
<h2>How R is calculated</h2>
<p>R uses prices only. It is the favorable price change divided by the absolute distance from entry to stop:</p>
<p>(exit - entry) times +1 for a long or -1 for a short, divided by the absolute value of (entry - stop).</p>
<p>Same made-up prices: long, entry 100, stop 95, exit 110. The favorable move is 10. The stop distance is 5. R is 10 / 5, which is 2. Fees do not change that 2. A long that exits exactly at 95 is (95 - 100) / 5, which is -1R, unless price gaps past the stop. A gap past the stop makes R worse than -1, because the exit, not the stop, is what the formula uses.</p>
<p>A short uses the same rule. Entry 100, stop 105, exit 90: favorable move 10, stop distance 5, R = 2. If the stop equals the entry, R is undefined and the journal leaves it blank.</p>
<h2>What the stats mean, and what they do not</h2>
<p>Basic stats on the free plan are P&amp;L, win rate, and averages, computed from the rows you entered. Advanced breakdowns (expectancy, profit factor, drawdown, and splits by setup, symbol, or weekday) are listed for Pro and Elite, which are not open yet. None of these figures are a forecast. A high win rate with small winners and large losers can still lose money. R makes that easier to see than win rate alone, because a -3R loss is not hidden by three +1R wins.</p>
<p>You can import and export CSV. Import only rows you are willing to store in your account. The <a href="../../calculator/#calc">position-size calculator</a> can set the share count before you log the trade. It does not require a sign-up. The journal does.</p>
""", J_FAQ)

SMA_FAQ = [
 ("Does this SMA test use future bars to decide the signal?",
  "No. The averages at a bar use that bar's close and older closes only. The order is filled at the next bar's open."),
 ("Can the free backtest sell short?",
  "No. The position is either long or flat. When the fast average is not above the slow average, the test is flat."),
 ("What fee should I type?",
  "The form asks for commission per side as a percent. The default 0.10 matches the old 10 basis-point default. Use a number that matches your own costs. The test will not look up your broker's fee."),
 ("Will a good backtest tell me the rule will keep working?",
  "No. The output is hypothetical. It can include the commission and slippage you type, and it still leaves out taxes and liquidity. A setting that fit old bars can fail on new ones. TraderFlo does not publish a sample profit for this rule."),
]
guide("sma-crossover-backtest", "SMA backtest",
 "SMA crossover backtest with fees, no look-ahead | TraderFlo",
 "How the TraderFlo SMA crossover backtest reads a signal at the close and fills at the next open, with commission and slippage. Hypothetical only. Not financial advice.",
 """<h1>SMA crossover backtest with fees and no look-ahead</h1>
<p class="lead">A simple moving average (SMA) is the average of the last N closing prices. A crossover test is long when a faster average is above a slower one. TraderFlo's <a href="../../backtest/">backtester</a> runs that rule on a CSV you supply. It does not download price history for you.</p>
""" + tool_cta(G) + """
<p class="muted">Educational tools, not financial advice. Backtest output is hypothetical.</p>
<h2>The rule, as this site runs it</h2>
<p>The fast length has to be shorter than the slow length. The form starts at 20 and 50. Those are starting values for the inputs, not a claim that 20 and 50 is a good system. The fast average is above the slow average, or it is not. While it is above, the target position is long. Otherwise the target position is flat. This test does not go short.</p>
<p>An SMA needs N closes before it exists. Earlier bars have no signal from that average.</p>
<h2>No look-ahead</h2>
<p>The signal uses the close of a bar. The fill is the open of the next bar. The test never buys at the close that generated the signal, and it never uses a later bar to decide an earlier one. Inside the engine, the position wanted at the end of bar i is traded at the open of bar i+1.</p>
<p>That still is not a live fill. A real open can gap, and a marketable order can pay the spread. The test assumes the open print.</p>
""" + mid_cta(G) + """
<h2>Fees, slippage, and cost drag</h2>
<p>You set commission per side as a percent, an optional fixed commission per side, and slippage per side as a percent. The commission default is 0.10 percent, which is the same as the earlier 10 basis-point default. That 0.10 percent matches Binance Regular User spot maker and taker fees on the public schedule at <a href="https://www.binance.com/en/fee/trading">binance.com/en/fee/trading</a>. It is an assumption, not a lookup of your account. Fixed commission defaults to 0. Slippage defaults to 0.05 percent per side as an educational placeholder. Investor.gov describes the bid-ask spread as a hidden trading cost: <a href="https://www.investor.gov/introduction-investing/investing-basics/glossary/bid-ask-spread">bid-ask spread</a>.</p>
<p>When the position changes, the fill is moved against you by the slippage percent, then equity is multiplied by (1 minus the commission percent) and any fixed commission is subtracted using the example start equity. Entering and later exiting is two sides. The result shows gross return with costs set to zero, net return after costs, cost drag as gross minus net, and the number of trades.</p>
<p>A public discussion of paper-trading costs is here: <a href="https://www.reddit.com/r/algotradingcrypto/comments/1y70i72/">r/algotradingcrypto thread</a>. This guide does not treat that thread as a TraderFlo result.</p>
<h2>Your data</h2>
<p>The CSV columns are date, open, high, low, and close. You can upload a file under 3 MB or paste the text. The server asks for at least 30 bars. On the free plan the cap is 1,000 bars and 3 backtests per 24 hours, and the only strategy is this SMA crossover. EMA, RSI, and Donchian tests are listed for Pro and Elite, which are not open yet. Use only data you have the right to use. The labelled synthetic demo is invented prices, so a result on it says nothing about a market.</p>
<h2>What the test leaves out</h2>
<ul>
<li>Any spread or slippage beyond the percent you typed.</li>
<li>Taxes, borrowing costs, and dividends.</li>
<li>Liquidity. A size that is huge relative to the bar is still filled at the slipped open in this test.</li>
<li>Short sales, and any rule that is not a close-to-close moving-average comparison.</li>
</ul>
<p>Parameter sweeps, which try many lengths and sort them, are an Elite feature and are not open. Sorting past settings by what already happened is a way to fool yourself. Even a single run can do that. Read the result as a description of those bars, then read the <a href="../risk-per-trade/">risk-per-trade guide</a> before you think about size. The <a href="../../backtest/">backtester</a> requires a free account so the daily limit can be enforced. The calculator does not.</p>
""", SMA_FAQ)

RISK_FAQ = [
 ("Does TraderFlo recommend a risk percent?",
  "No. The calculator uses the percent you type. This page shows how a fixed percent compounds across a streak of losses. It does not name a correct percent."),
 ("Is the losing-streak table a backtest?",
  "No. It is (1 minus the risk percent) raised to the number of losses, rounded to two decimal places. Every loss is assumed to be exactly that percent of the equity left at that moment. No market prices are used."),
 ("What is risk of ruin in the model on this page?",
  "In the even-payoff model, it is the chance of going broke before the bankroll can grow without a ceiling, if every bet is the same size and the win chance never changes. The number is the formula's output for the inputs you assume. It is not a measured rate for any trader."),
 ("Can I lose more than the risk percent?",
  "Yes. A gap through the stop, a fee, or leverage can make one loss larger than the percent you planned. With leverage, a loss can be larger than the account."),
]
guide("risk-per-trade", "Risk per trade",
 "How much to risk per trade, and risk of ruin | TraderFlo",
 "A plain explanation of risk per trade: how a fixed percent compounds across losses, and what a simple risk-of-ruin formula assumes. Educational, not financial advice.",
 """<h1>How much to risk per trade</h1>
<p class="lead">Risk per trade, on this site, means the percent of the account you would lose if the stop were hit and the fill matched that stop. The <a href="../../calculator/#calc">position-size calculator</a> turns that percent into a position size. It does not tell you which percent to use. Neither does this page.</p>
""" + tool_cta(G) + """
<p class="muted">Educational tools, not financial advice. Nothing below is a forecast, a backtest, or a record of anyone's trading.</p>
<h2>What the percent controls</h2>
<p>Dollar risk is the account times the percent. A larger percent means a larger position for the same stop, and a deeper hole after a loss. A smaller percent means the opposite. There is a cost to each side: too large, and a streak you will eventually see can do serious damage; too small, and costs can eat the idea. This page does not balance that for you, because it does not know your costs, your income, or your tolerance for a drawdown.</p>
<h2>A streak of losses is arithmetic</h2>
<p>Suppose every loss removes exactly r of the equity you have at that moment, and nothing else changes. After n losses the fraction left is (1 - r) to the power n. The table uses that formula and rounds the percent remaining to two decimal places. It is not a simulation of prices.</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="Fraction of equity left after a streak of fixed-percent losses"><table>
<caption class="muted">Compounding arithmetic on an assumed constant loss percent. Not a market result.</caption>
<thead><tr><th scope="col">Risk per loss</th><th scope="col">Left after 10 losses</th><th scope="col">Left after 20 losses</th></tr></thead>
<tbody>
<tr><th scope="row">1%</th><td>90.44%</td><td>81.79%</td></tr>
<tr><th scope="row">2%</th><td>81.71%</td><td>66.76%</td></tr>
<tr><th scope="row">5%</th><td>59.87%</td><td>35.85%</td></tr>
<tr><th scope="row">10%</th><td>34.87%</td><td>12.16%</td></tr>
</tbody></table></div>
<p>Ten losses in a row is not exotic if you take many trades, even when the idea has an edge. The table does not say you will have ten losses. It says what the account looks like if you do, under the strict assumption that each loss is exactly the planned percent. A gap makes it worse. A win between the losses makes it better. The <a href="../position-size-calculator/">position-size guide</a> shows how the percent becomes a share count once you have also chosen a stop.</p>
""" + mid_cta(G) + """
<h2>Risk of ruin, in one simplified model</h2>
<p>Risk of ruin is the chance of hitting a bust level before you reach some better outcome. A textbook model from even-money betting, not from a trading study, says this: each bet wins with a fixed chance p and loses with chance 1 - p, the win and the loss are the same size, and you bet a fixed unit. If p is above one half, one formula for the chance of going broke with a bankroll of U units is ((1 - p) / p) raised to U.</p>
<p>Illustration of that formula only. Assume p is 0.55, so the edge is small, and the bankroll is 20 bets. (1 - 0.55) / 0.55 is 0.45 / 0.55. Raised to the 20th power, that is about 0.018, a bit under 2 in 100. Change the assumption and the output changes. If p is 0.50 or less, (1 - p) / p is 1 or more, and this model says ruin is certain if the betting continues. Those sentences describe the formula. They are not a rate measured on TraderFlo, and TraderFlo has no win-rate statistic to plug in.</p>
<p>Real trading breaks the model in ways that usually make the tidy number too optimistic. You do not know p. Wins and losses are not equal: that is what an R-multiple is for, and the <a href="../trading-journal-r-multiple/">journal guide</a> shows the formula. Stops are skipped by gaps. Leverage can lose more than the cash in the account. A percent that feels small on one trade is not small across a streak, which is all the table above is saying.</p>
<h2>What to do with this</h2>
<p>Write down a percent you could still fund after a long losing streak, using the table as arithmetic, not as a prediction. Put that percent in the <a href="../../calculator/#calc">calculator</a> with your own entry and stop. If the size rounds to zero, the stop is far relative to the risk budget, or the budget is smaller than one unit. Do not raise the percent just to force a size. Pro and Elite plans are not part of this decision: they are not open, and a paid plan would not change the formula.</p>
""", RISK_FAQ)

DESK_FAQ = [
 ("Does the Strategy Desk send orders to a broker?",
  "No. It is a paper replay. It does not connect to a broker, an exchange, or a wallet, and it does not place a real order."),
 ("What is the DEMO session?",
  "A synthetic series generated on the server from a seed you pick. The token, the copy-buy figures, and the headlines are invented. A result on DEMO data says nothing about any real market."),
 ("Can I replay my own CSV today?",
  "CSV replay is listed for Pro and Elite. Those plans are not open yet. The free desk replays the DEMO session, with a daily cap."),
 ("Is the aggressive example a strategy?",
  "No. It is labelled on the desk as a high-risk illustration: a very large fraction of equity, a wide stop, and simulated leverage. It is not a recommendation, and the rule types it needs are not on the free plan."),
]
guide("paper-trading-desk", "Paper desk",
 "Paper trading strategy desk, explained | TraderFlo",
 "What the TraderFlo Strategy Desk simulates: rule cards, a labelled DEMO session, and a paper replay with no broker orders. Educational, not financial advice.",
 """<h1>Paper trading Strategy Desk, explained</h1>
<p class="lead">The <a href="../../desk/">Strategy Desk</a> replays rules you write against a labelled DEMO session, or against a CSV on plans that are not open yet. Every figure it shows is simulated. It is not a signal, and it is not a connection to a market.</p>
""" + tool_cta(G) + """
<p class="muted">Educational tools, not financial advice. Simulated results do not predict future results.</p>
<h2>What you are looking at</h2>
<p>You build rules as cards. Entry rules have to all pass, or the entry is skipped and the desk logs the reason. The replay walks bars in time order. A signal at a bar's close is filled at the next bar's open. You set a fee per side and a slippage figure, in basis points, and those are applied to the paper fill. Stops are checked before targets inside a bar, which is the cautious assumption when a bar's path is unknown. The desk does not know which came first inside a real bar, because a CSV bar does not say.</p>
<p>The screen marks the run as simulated. The DEMO label stays on DEMO data. Blue and yellow markers are paper buys and paper sells. The shaded band is volume at price computed from the bars on screen, not an order book.</p>
""" + mid_cta(G) + """
<h2>DEMO data is invented</h2>
<p>The free desk uses a DEMO session. The server builds it from the session number you type. The token is invented. Copy-buy amounts and headlines in that series are invented. Two people who type the same session number get the same series, because the seed is fixed. That makes a bug easier to report. It does not make the series a market. A pretty equity curve on DEMO data is a picture of the invented series plus your rules. It is not evidence about any coin, stock, or strategy you might trade.</p>
<p>CSV replay, more saved rule sets, trailing stops, and headline rules are listed for Pro and Elite. Those plans are not open, and this site does not take payment for them. On the free plan you can save one rule set, use the copy trigger, floor, sizing, stop, take profit, and time-limit rules, and run the DEMO replay up to the daily cap shown on the pricing page (20 replays per 24 hours).</p>
<h2>The aggressive example</h2>
<p>The desk includes a preset that sizes most of the paper equity on each trade, uses a wide stop, and applies simulated leverage to headlines. The page tells you that rules like that can lose the whole account in one move, and that gaps can skip stops. Loading it requires you to acknowledge that it is an illustration of extreme risk, not a strategy to follow. It also needs rule types that are not on the free plan. Leave it alone unless you are studying how fast a reckless rule fails in a simulator.</p>
<h2>How this differs from the backtester</h2>
<p>The <a href="../sma-crossover-backtest/">SMA backtest</a> is a long-or-flat moving-average test on OHLC bars you upload. The desk is a rule-card replay aimed at a paper account, with skip reasons and, on DEMO, an invented token. Neither one submits an order. Neither one is financial advice. If you want a size before you ever write a rule, use the <a href="../../calculator/#calc">position-size calculator</a>. It does not need an account, and it does not use DEMO data.</p>
<p>The other TraderFlo name on the web, the Yaro Security paper desk linked in the footer, is a different page with its own positioning. This guide describes only the desk on this site.</p>
""", DESK_FAQ)

def write_sitemap():
    lines = ['<?xml version="1.0" encoding="UTF-8"?>',
             '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for p in SITEMAP:
        lines.append("  <url><loc>%s%s</loc><lastmod>%s</lastmod></url>" % (SITE, p, LASTMOD))
    lines.append("</urlset>")
    lines.append("")
    with open(os.path.join(ROOT, "sitemap.xml"), "w") as f:
        f.write("\n".join(lines))

def write_robots():
    with open(os.path.join(ROOT, "robots.txt"), "w") as f:
        f.write("User-agent: *\nAllow: /\nSitemap: https://yarosim.github.io/traderflo/sitemap.xml\n")

write_robots()
write_sitemap()
print("built", len(SITEMAP), "urls")
