import { $, el, sb, say, friendly, getPlan, getAllLimits, api, TIER_NAME } from './core.js';
const msg = $('#a-msg');
const params = new URLSearchParams(location.search);
if (params.get('checkout') === 'success') say(msg, 'Thanks. Your plan updates as soon as Stripe confirms the payment (usually within a minute).', 'ok');
async function render() {
  const p = await getPlan();
  $('#a-out').classList.toggle('hidden', p.signedIn); $('#a-in').classList.toggle('hidden', !p.signedIn);
  if (!p.signedIn) { if (location.hash === '#signup') $('#su-email').focus(); return; }
  $('#a-email').textContent = p.email; $('#a-tier').textContent = TIER_NAME[p.tier];
  const all = await getAllLimits().catch(() => []); const l = all.find(x => x.tier === p.tier);
  if (l) $('#a-limits').replaceChildren(
    el('li', {}, l.watchlist_symbols + ' watchlist symbols'),
    el('li', {}, l.journal_trades_per_month ? l.journal_trades_per_month + ' new journal trades per month' : 'Unlimited journal trades'),
    el('li', {}, l.backtests_per_day + ' backtests per 24 hours, up to ' + l.backtest_max_bars.toLocaleString() + ' bars'),
    el('li', {}, l.advanced_stats ? 'Advanced journal analytics' : 'Basic journal stats'),
    el('li', {}, l.sweep_max_combos ? 'Parameter sweeps up to ' + l.sweep_max_combos + ' combinations' : 'Single-run backtests'));
  $('#a-manage').classList.toggle('hidden', p.tier === 'free');
}
$('#su-form').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  if (!f.agree.checked) { say(msg, 'Please accept the Terms and Risk Disclosure.', 'bad'); return; }
  if (f.password.value.length < 10) { say(msg, 'Use a password of at least 10 characters.', 'bad'); return; }
  const { data, error } = await sb.auth.signUp({ email: f.email.value.trim(), password: f.password.value, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) say(msg, friendly(error), 'bad');
  else if (data.session) { say(msg, 'Account created. You are signed in.', 'ok'); render(); }
  else say(msg, 'Check your inbox and click the confirmation link, then come back here and sign in.', 'ok');
});
$('#si-form').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  if (error) say(msg, friendly(error), 'bad'); else { say(msg, 'Signed in.', 'ok'); render(); }
});
$('#reset').addEventListener('click', async () => {
  const email = $('#si-email').value.trim(); if (!email) { say(msg, 'Enter your email in the sign-in form first.', 'bad'); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '#reset' });
  say(msg, error ? friendly(error) : 'If that email has an account, a reset link is on its way.', error ? 'bad' : 'ok');
});
sb.auth.onAuthStateChange(async (evt) => {
  if (evt === 'PASSWORD_RECOVERY') {
    const pw = prompt('Enter a new password (at least 10 characters):');
    if (pw && pw.length >= 10) { const { error } = await sb.auth.updateUser({ password: pw }); say(msg, error ? friendly(error) : 'Password updated.', error ? 'bad' : 'ok'); }
  }
});
$('#signout').addEventListener('click', async () => { await sb.auth.signOut(); say(msg, 'Signed out.', 'ok'); render(); });
$('#a-manage').addEventListener('click', async () => {
  try { const { url } = await api('/api/portal', {}); location.href = url; } catch (err) { say(msg, friendly(err), 'bad'); }
});
$('#delete').addEventListener('click', async () => {
  const v = prompt('This permanently deletes your account, watchlist, journal and backtest history. Type DELETE to confirm.');
  if (v !== 'DELETE') return;
  const { error } = await sb.rpc('delete_my_account');
  if (error) { say(msg, friendly(error), 'bad'); return; }
  await sb.auth.signOut(); say(msg, 'Your account and data were deleted.', 'ok'); render();
});
render();
