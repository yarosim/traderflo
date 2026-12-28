// DOM helpers that do not need Supabase. Public pages load this instead of the auth bundle.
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
