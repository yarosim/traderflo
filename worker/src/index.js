// TraderFlo API Worker: backtests (tier-gated through Supabase RPC), Stripe Checkout (subscription) and webhook.
// No request logging. Secrets come only from Worker secrets: STRIPE_API_KEY, STRIPE_WEBHOOK_SECRET, BILLING_RPC_SECRET.
import { runBacktest, cleanBars, expandSweep, STRATEGIES } from './backtest.js';
import { verifyStripeSignature, formEncode, billingMode, priceFor, tierForPrice } from './stripe.js';

const MAX_BODY = 2_000_000;
const BASE_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};

function cors(env, req) {
  const origin = req.headers.get('origin');
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) {
    return { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'authorization,content-type', 'access-control-max-age': '600', vary: 'Origin' };
  }
  return { vary: 'Origin' };
}
const json = (env, req, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, ...cors(env, req) } });
const fail = (env, req, status, code, message) => json(env, req, { error: code, message }, status);

async function readBody(req) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) throw new Error('TOO_LARGE');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Error('TOO_LARGE');
  return text;
}

async function getUser(env, req) {
  const auth = req.headers.get('authorization') || '';
  const m = auth.match(/^Bearer ([A-Za-z0-9._-]{20,4096})$/);
  if (!m) return null;
  const r = await fetch(env.SUPABASE_URL + '/auth/v1/user', { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + m[1] } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: u.id, email: u.email, token: m[1] } : null;
}

async function rpc(env, fn, args, token) {
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + (token || env.SUPABASE_ANON_KEY), 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch { /* not json */ }
  return { ok: r.ok, status: r.status, data };
}

async function limited(env, binding, key) {
  const rl = env[binding];
  if (!rl || typeof rl.limit !== 'function') return false;
  const { success } = await rl.limit({ key });
  return !success;
}

async function stripeCall(env, method, path, params) {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: { authorization: 'Bearer ' + env.STRIPE_API_KEY, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': '2024-06-20' },
    body: params ? formEncode(params) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('STRIPE_' + r.status);
  return data;
}

async function handleBacktest(env, req) {
  const user = await getUser(env, req);
  if (!user) return fail(env, req, 401, 'AUTH_REQUIRED', 'Sign in to run backtests.');
  if (await limited(env, 'RL_BACKTEST', user.id)) return fail(env, req, 429, 'RATE_LIMITED', 'Too many requests. Try again in a minute.');
  let body;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return fail(env, req, e.message === 'TOO_LARGE' ? 413 : 400, 'BAD_INPUT', 'Send JSON under 2 MB.'); }
  const strategy = String(body.strategy || '');
  if (!STRATEGIES[strategy]) return fail(env, req, 400, 'BAD_INPUT', 'Unknown strategy.');
  let bars, combos = 1;
  try {
    bars = cleanBars(body.bars, 20000);
    if (body.sweep) combos = expandSweep(strategy, body.sweep).length;
  } catch (e) { return fail(env, req, 400, 'BAD_INPUT', String(e.message).replace(/^BAD_INPUT: /, '')); }
  const gate = await rpc(env, 'consume_backtest_run', { p_strategy: strategy, p_bars: bars.length, p_combos: combos }, user.token);
  if (!gate.ok) {
    const msg = (gate.data && gate.data.message) || '';
    const m = msg.match(/^(TIER_LIMIT|TIER_REQUIRED|BAD_INPUT|AUTH_REQUIRED): ?(.*)$/);
    return fail(env, req, m ? (m[1] === 'BAD_INPUT' ? 400 : 403) : 502, m ? m[1] : 'GATE_ERROR', m ? m[2] : 'Could not check your plan. Try again.');
  }
  try {
    const result = runBacktest({ strategy, params: body.params || {}, bars, fee_bps: body.fee_bps, sweep: body.sweep || null });
    return json(env, req, { ...result, plan: gate.data, bars: bars.length });
  } catch (e) { return fail(env, req, 400, 'BAD_INPUT', String(e.message).replace(/^BAD_INPUT: /, '')); }
}

async function handleCheckout(env, req) {
  const mode = billingMode(env);
  if (mode === 'coming_soon') return fail(env, req, 503, 'COMING_SOON', 'Paid plans open soon. The Free plan is fully available now.');
  const user = await getUser(env, req);
  if (!user) return fail(env, req, 401, 'AUTH_REQUIRED', 'Create a free account or sign in first.');
  if (await limited(env, 'RL_BILLING', user.id)) return fail(env, req, 429, 'RATE_LIMITED', 'Too many requests.');
  let body; try { body = JSON.parse(await readBody(req)); } catch { return fail(env, req, 400, 'BAD_INPUT', 'Bad request.'); }
  const tier = body.tier, interval = body.interval;
  const price = priceFor(env, tier, interval);
  if (!price) return fail(env, req, 400, 'BAD_INPUT', 'Choose Pro or Elite, monthly or yearly.');
  const prof = await fetch(env.SUPABASE_URL + '/rest/v1/profiles?select=stripe_customer_id&user_id=eq.' + user.id, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + user.token } }).then(r => r.json()).catch(() => []);
  const customer = Array.isArray(prof) && prof[0] && prof[0].stripe_customer_id;
  try {
    const s = await stripeCall(env, 'POST', 'checkout/sessions', {
      mode: 'subscription',
      line_items: { 0: { price, quantity: 1 } },
      success_url: env.SITE_URL + 'account/?checkout=success',
      cancel_url: env.SITE_URL + 'pricing/?checkout=cancelled',
      client_reference_id: user.id,
      customer: customer || undefined,
      customer_email: customer ? undefined : user.email,
      metadata: { user_id: user.id, tier },
      subscription_data: { metadata: { user_id: user.id, tier } },
    });
    return json(env, req, { url: s.url, mode });
  } catch { return fail(env, req, 502, 'STRIPE_ERROR', 'Checkout is unavailable right now.'); }
}

async function handlePortal(env, req) {
  if (billingMode(env) === 'coming_soon') return fail(env, req, 503, 'COMING_SOON', 'Billing opens soon.');
  const user = await getUser(env, req);
  if (!user) return fail(env, req, 401, 'AUTH_REQUIRED', 'Sign in first.');
  const prof = await fetch(env.SUPABASE_URL + '/rest/v1/profiles?select=stripe_customer_id&user_id=eq.' + user.id, { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + user.token } }).then(r => r.json()).catch(() => []);
  const customer = Array.isArray(prof) && prof[0] && prof[0].stripe_customer_id;
  if (!customer) return fail(env, req, 404, 'NO_SUBSCRIPTION', 'No subscription found for this account.');
  try {
    const s = await stripeCall(env, 'POST', 'billing_portal/sessions', { customer, return_url: env.SITE_URL + 'account/' });
    return json(env, req, { url: s.url });
  } catch { return fail(env, req, 502, 'STRIPE_ERROR', 'Billing portal is unavailable right now.'); }
}

async function applySub(env, sub, fallbackUser) {
  const item = sub.items && sub.items.data && sub.items.data[0];
  const priceId = item && item.price && item.price.id;
  const userId = (sub.metadata && sub.metadata.user_id) || fallbackUser;
  if (!userId || !/^[0-9a-f-]{36}$/.test(userId)) return false;
  const active = ['active', 'trialing'].includes(sub.status);
  const tier = active ? (tierForPrice(env, priceId) || 'free') : 'free';
  const end = sub.current_period_end || (item && item.current_period_end) || null;
  const r = await rpc(env, 'apply_subscription', {
    p_secret: env.BILLING_RPC_SECRET, p_user: userId, p_tier: tier, p_customer: typeof sub.customer === 'string' ? sub.customer : null,
    p_subscription: sub.id, p_status: sub.status, p_period_end: end ? new Date(end * 1000).toISOString() : null,
  });
  return r.ok;
}

async function handleWebhook(env, req) {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.STRIPE_API_KEY || !env.BILLING_RPC_SECRET) return fail(env, req, 503, 'NOT_CONFIGURED', 'Webhook not configured.');
  let payload; try { payload = await readBody(req); } catch { return fail(env, req, 413, 'TOO_LARGE', 'Too large.'); }
  const ok = await verifyStripeSignature(payload, req.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return fail(env, req, 400, 'BAD_SIGNATURE', 'Invalid signature.');
  const evt = JSON.parse(payload);
  const keyIsLive = /^(sk|rk)_live_/.test(env.STRIPE_API_KEY);
  if (Boolean(evt.livemode) !== keyIsLive) return json(env, req, { received: true, ignored: 'mode_mismatch' });
  const obj = evt.data && evt.data.object;
  try {
    if (evt.type === 'checkout.session.completed' && obj.mode === 'subscription' && obj.subscription) {
      const sub = await stripeCall(env, 'GET', 'subscriptions/' + encodeURIComponent(obj.subscription));
      await applySub(env, sub, obj.client_reference_id);
    } else if (['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(evt.type)) {
      await applySub(env, obj, null);
    }
  } catch { return fail(env, req, 500, 'PROCESSING_ERROR', 'Retry later.'); }
  return json(env, req, { received: true });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors(env, req), 'cache-control': 'no-store' } });
    try {
      if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/api/config')) {
        return json(env, req, { ok: true, service: 'traderflo-api', billing: billingMode(env), strategies: Object.fromEntries(Object.entries(STRATEGIES).map(([k, v]) => [k, v.label])) });
      }
      if (req.method === 'POST' && url.pathname === '/api/backtest') return await handleBacktest(env, req);
      if (req.method === 'POST' && url.pathname === '/api/checkout') return await handleCheckout(env, req);
      if (req.method === 'POST' && url.pathname === '/api/portal') return await handlePortal(env, req);
      if (req.method === 'POST' && url.pathname === '/api/stripe/webhook') return await handleWebhook(env, req);
      return fail(env, req, 404, 'NOT_FOUND', 'Not found.');
    } catch { return fail(env, req, 500, 'SERVER_ERROR', 'Something went wrong.'); }
  },
};
