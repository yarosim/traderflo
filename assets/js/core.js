import { SUPABASE_URL, SUPABASE_KEY, API_BASE } from './config.js';
export { $, el, fmt, say, friendly, tvWidget, downloadText, toCSV, parseCSV } from './ui.js';
import { $, el } from './ui.js';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export async function getSession() { const { data } = await sb.auth.getSession(); return data.session || null; }
export async function getPlan() {
  const s = await getSession(); if (!s) return { tier: 'free', signedIn: false, limits: await getLimits('free') };
  const { data: tier } = await sb.rpc('current_tier');
  return { tier: tier || 'free', signedIn: true, email: s.user.email, limits: await getLimits(tier || 'free') };
}
let limitsCache = null;
export async function getAllLimits() {
  if (limitsCache) return limitsCache;
  const { data, error } = await sb.from('tier_limits').select('*').order('rank');
  if (error) throw error; limitsCache = data; return data;
}
export async function getLimits(tier) { const all = await getAllLimits().catch(() => []); return all.find(x => x.tier === tier) || null; }
export const TIER_NAME = { free: 'Free', pro: 'Pro', elite: 'Elite' };

export async function api(path, body) {
  const s = await getSession();
  const r = await fetch(API_BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s.access_token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.message || ('Request failed (' + r.status + ')')); e.code = data.error; e.status = r.status; throw e; }
  return data;
}

async function renderAuthBox() {
  const box = $('#authbox'); if (!box) return;
  const base = document.documentElement.dataset.base || './';
  const s = await getSession();
  if (!s) { box.replaceChildren(el('a', { href: base + 'account/' }, 'Sign in'), el('a', { href: base + 'account/#signup', class: 'btn small' }, 'Start free')); return; }
  let tier = 'free'; try { const { data } = await sb.rpc('current_tier'); tier = data || 'free'; } catch { /* keep free */ }
  box.replaceChildren(el('span', {}, (s.user.email || 'Signed in') + ' · '), el('span', { class: 'badge' }, TIER_NAME[tier] + ' plan'), el('a', { href: base + 'account/' }, 'Account'));
}
renderAuthBox();
sb.auth.onAuthStateChange((evt) => { if (evt === 'SIGNED_IN' || evt === 'SIGNED_OUT') renderAuthBox(); });
