import { SUPABASE_URL, SUPABASE_KEY, API_BASE } from './config.js';

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}
export const fmt = (n, d = 2) => (n === null || n === undefined || !Number.isFinite(Number(n))) ? '–' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export function say(node, text, kind = '') { if (!node) return; node.textContent = text; node.className = 'msg ' + kind; }
export function friendly(err) {
  const m = (err && (err.message || err.error_description || err.msg)) || String(err || 'Something went wrong');
  return m.replace(/^(TIER_LIMIT|TIER_REQUIRED|BAD_INPUT|AUTH_REQUIRED):\s*/, '');
}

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

// TradingView free widget, embedded as an iframe (no third-party script on our pages). Attribution kept as TradingView requires.
export function tvWidget(container, widget, settings, title) {
  const cfg = { ...settings, width: '100%', height: '100%', colorTheme: 'dark', isTransparent: false, locale: 'en', 'page-uri': location.host + location.pathname };
  const src = 'https://www.tradingview-widget.com/embed-widget/' + widget + '/?locale=en#' + encodeURIComponent(JSON.stringify(cfg));
  container.replaceChildren(
    el('div', { class: 'tv ' + (container.dataset.h || 'h-tv') }, el('iframe', { src, title, loading: 'lazy', referrerpolicy: 'origin', allow: 'clipboard-write', class: container.dataset.h || 'h-tv' })),
    el('p', { class: 'tv-credit' }, el('a', { href: 'https://www.tradingview.com/', rel: 'noopener nofollow', target: '_blank' }, 'Track all markets on TradingView')),
  );
}

export function downloadText(name, text, type = 'text/csv') {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export function toCSV(rows, cols) {
  const q = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
}
export function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',' || ch === ';' || ch === '\t') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some(x => x.trim() !== '')) rows.push(row);
  return rows;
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
