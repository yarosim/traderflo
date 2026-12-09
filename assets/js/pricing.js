import { $, say, api, getSession, friendly } from './core.js';
import { PRICES } from './config.js';
let interval = 'month', billing = 'coming_soon';
const msg = $('#p-msg');
function paint() {
  for (const t of ['pro', 'elite']) {
    const node = $('#price-' + t), btn = $('#buy-' + t);
    if (PRICES && PRICES[t]) {
      const v = PRICES[t][interval];
      node.textContent = '$' + v + (interval === 'month' ? ' / month' : ' / year');
    } else node.textContent = 'Price coming soon';
    const live = billing !== 'coming_soon' && PRICES;
    btn.textContent = live ? 'Choose ' + (t === 'pro' ? 'Pro' : 'Elite') : 'Coming soon';
    btn.disabled = !live; btn.setAttribute('aria-disabled', String(!live));
  }
  $('#billing-note').textContent = billing === 'coming_soon' ? 'Paid plans are not open yet. The Free plan is fully available now, with no card needed.' : billing === 'test' ? 'Checkout is in Stripe TEST mode: no real charges.' : '';
}
document.querySelectorAll('.toggle button').forEach(b => b.addEventListener('click', () => {
  interval = b.dataset.interval; document.querySelectorAll('.toggle button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); paint();
}));
for (const t of ['pro', 'elite']) $('#buy-' + t).addEventListener('click', async () => {
  if (!(await getSession())) { location.href = '../account/#signup'; return; }
  try { const { url } = await api('/api/checkout', { tier: t, interval }); location.href = url; } catch (err) { say(msg, friendly(err), 'bad'); }
});
api('/api/config').then(c => { billing = c.billing; paint(); }).catch(() => paint());
paint();
if (new URLSearchParams(location.search).get('checkout') === 'cancelled') say(msg, 'Checkout cancelled. Nothing was charged.', 'warn');
