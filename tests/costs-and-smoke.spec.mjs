import { test, expect } from '@playwright/test';
import { runBacktest, cleanBars } from '../worker/src/backtest.js';

const TOOL_PAGES = [
  ['/', 'Home'],
  ['/calculator/', 'calculator'],
  ['/journal/', 'journal'],
  ['/backtest/', 'backtester'],
  ['/desk/', 'desk'],
  ['/pricing/', 'pricing'],
];

function watchConsole(page) {
  const errors = [];
  page.on('pageerror', err => errors.push(String(err)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  return errors;
}

async function mockNetwork(page) {
  await page.route('https://jalyoqhfvjgkdpplxfbn.supabase.co/**', async route => {
    const url = route.request().url();
    if (url.includes('/auth/v1/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    if (url.includes('/rest/v1/tier_limits')) {
      return route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify([{ tier: 'free', rank: 1, backtests_per_day: 3, backtest_max_bars: 1000, strategies: ['sma_cross'], sweep_max_combos: 0, journal_trades_per_month: 30, desk_csv: false, desk_runs_per_day: 20, desk_rule_types: ['copy_trigger', 'floor', 'sizing', 'stop', 'take_profit', 'time_limits'] }]),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.route('https://traderflo-api.yarosimpro.workers.dev/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/api/config' || url.pathname === '/health') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, billing: 'coming_soon' }) });
    }
    if (url.pathname === '/api/desk/presets') {
      return route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ presets: { conservative: {
          copy_trigger: { enabled: true, min_buy_usd: 20 }, floor: { enabled: true, min_market_cap: 10000 },
          sizing: { enabled: true, mode: 'risk_pct', risk_pct: 1, test_bet_pct: 0, max_pct_of_mc: 0.5, max_equity_pct: 20 },
          stop: { enabled: true, pct: 10 }, take_profit: { enabled: true, first_mult: 1.2, first_frac: 0.5, final_mult: 1.4 },
          trail: { enabled: false, activate_pct: 5, trail_pct: 10 },
          headline: { enabled: false, wait_close_in_favor: true, leverage: 1, margin_stop_pct: 10, trail_after_pct: 10, trail_pct: 5, max_hours: 3, flat_by_hour_utc: 7 },
          time_limits: { enabled: true, max_hours: 4 },
        } } }),
      });
    }
    if (url.pathname === '/api/backtest' && req.method() === 'POST') {
      const body = req.postDataJSON();
      const bars = cleanBars(body.bars, 20000);
      const result = runBacktest({ strategy: body.strategy, params: body.params || {}, bars, fee_bps: body.fee_bps, commission_pct: body.commission_pct, commission_fixed: body.commission_fixed, slippage_pct: body.slippage_pct, start_equity: body.start_equity, sweep: body.sweep || null });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...result, plan: { remaining: 2 }, bars: bars.length }) });
    }
    if (url.pathname === '/api/desk/replay') {
      const t0 = Date.UTC(2026, 0, 5);
      const rows = Array.from({ length: 8 }, (_, i) => [t0 + i * 60000, 1, 1.01, 0.99, 1, 1000, 12000, null, null]);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        simulated: true, demo: true, bars: rows.length, plan: { tier: 'guest' }, rows,
        results: [{ rules: {}, summary: { start_equity: 1000, end_equity: 1000, return_pct: 0, max_drawdown_pct: 0, trades: 0, winning_trades: 0, skipped: 0, fees_paid: 0 }, trades: [], equity: rows.map(r => [r[0], 1000]), orders: [], events: [], skips: [], skip_counts: {}, agents: Object.fromEntries(['copy_trigger', 'floor', 'sizing', 'stop', 'take_profit', 'trail', 'headline', 'time_limits', 'logger'].map(t => [t, { checks: 0, pass: 0, fail: 0 }])) }],
      }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

test.describe('cost math', () => {
  test('calculator known example includes round-trip costs and break-even move', async ({ page }) => {
    const errors = watchConsole(page);
    await mockNetwork(page);
    await page.goto('/calculator/');
    await page.fill('#c-balance', '10000');
    await page.fill('#c-risk', '1');
    await page.fill('#c-entry', '100');
    await page.fill('#c-stop', '95');
    await page.fill('#c-costs', '0');
    await page.click('button[type=submit]');
    await expect(page.locator('#calc-out')).toContainText('20 shares');
    await expect(page.locator('#calc-out')).toContainText('Break-even move');
    await expect(page.locator('#calc-out')).toContainText('0.00%');

    // Example only: 1% round-trip cost on entry 100 is 1 per share. Risk per share becomes 6. floor(100/6)=16.
    await page.fill('#c-costs', '1');
    await page.click('button[type=submit]');
    await expect(page.locator('#calc-out')).toContainText('16 shares');
    await expect(page.locator('#calc-out')).toContainText('1.00%');
    await expect(page.getByText('Simulated, not financial advice').first()).toBeVisible();
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('backtester known example shows gross, net, cost drag and trade count', async ({ page }) => {
    const errors = watchConsole(page);
    await mockNetwork(page);
    await page.goto('/backtest/');
    const rows = ['date,open,high,low,close'];
    for (let i = 0; i < 80; i++) {
      const c = 100 + i;
      rows.push(`2024-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z,${c},${c + 1},${c - 1},${c}`);
    }
    // Unique timestamps: the loop above can collide on day numbers. Use ISO dates instead.
    const csv = ['date,open,high,low,close'];
    const start = Date.UTC(2024, 0, 1);
    for (let i = 0; i < 80; i++) {
      const c = 100 + i;
      csv.push(`${new Date(start + i * 86400000).toISOString()},${c},${c + 1},${c - 1},${c}`);
    }
    await page.fill('#bt-paste', csv.join('\n'));
    await page.click('#bt-paste-load');
    await expect(page.locator('#bt-data-info')).toContainText('80 bars');
    await page.fill('#p-fast', '5');
    await page.fill('#p-slow', '20');
    await page.fill('#bt-commission', '1');
    await page.fill('#bt-slip', '0.5');
    await page.fill('#bt-fixed', '0');
    await page.click('#bt-run');
    await expect(page.locator('#bt-out')).toContainText('Gross return');
    await expect(page.locator('#bt-out')).toContainText('Net return');
    await expect(page.locator('#bt-out')).toContainText('Cost drag');
    await expect(page.locator('#bt-out')).toContainText('Trades');
    const stats = page.locator('#bt-out .stat');
    const text = await page.locator('#bt-out').innerText();
    const gross = Number((text.match(/Gross return\n?([-\d.]+)%/) || text.match(/([-\d.]+)%\s*Gross return/))?.[1]);
    // Stats render as <b>value</b><span>label</span>
    const grossVal = await stats.filter({ hasText: 'Gross return' }).locator('b').innerText();
    const netVal = await stats.filter({ hasText: 'Net return' }).locator('b').innerText();
    const dragVal = await stats.filter({ hasText: 'Cost drag' }).locator('b').innerText();
    const tradesVal = await stats.filter({ has: page.locator('span', { hasText: /^Trades$/ }) }).locator('b').innerText();
    expect(Number(tradesVal)).toBe(1);
    expect(parseFloat(netVal)).toBeLessThan(parseFloat(grossVal));
    expect(parseFloat(dragVal)).toBeGreaterThan(0);
    await expect(page.getByText('Simulated, not financial advice').first()).toBeVisible();
    expect(errors, errors.join('\n')).toEqual([]);
  });
});

test.describe('smoke', () => {
  for (const [path] of TOOL_PAGES) {
    test(`smoke ${path}`, async ({ page }) => {
      const errors = watchConsole(page);
      await mockNetwork(page);
      await page.goto(path);
      if (path === '/desk/') await expect(page.locator('#d-msg')).not.toHaveText('', { timeout: 10000 });
      await expect(page.getByText(/not financial advice/i).first()).toBeVisible();
      await expect(page.locator('a[href*="checkout.stripe.com"], a[href*="buy.stripe.com"]')).toHaveCount(0);
      if (path === '/pricing/') {
        await expect(page.locator('#buy-pro')).toBeDisabled();
        await expect(page.locator('#buy-elite')).toBeDisabled();
        await expect(page.locator('#buy-pro')).toHaveText(/Coming soon/i);
        await expect(page.locator('#buy-elite')).toHaveText(/Coming soon/i);
      }
      if (path === '/calculator/' || path === '/journal/' || path === '/backtest/' || path === '/desk/') {
        await expect(page.getByText(/Simulated, not financial advice|SIMULATED AND EDUCATIONAL ONLY/i).first()).toBeVisible();
      }
      expect(errors, errors.join('\n')).toEqual([]);
    });
  }
});
