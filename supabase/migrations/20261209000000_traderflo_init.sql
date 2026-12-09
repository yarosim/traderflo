-- TraderFlo schema v1 (2026-12-09). RLS on every user table; tier limits enforced in the database.
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.app_secrets (
  name text primary key,
  sha256 bytea not null,
  updated_at timestamptz not null default now()
);
alter table private.app_secrets enable row level security;

-- Plan limits (public, read-only)
create table public.tier_limits (
  tier text primary key check (tier in ('free','pro','elite')),
  rank int not null,
  watchlist_symbols int not null,
  journal_trades_per_month int,          -- null = unlimited
  journal_trades_total int not null,
  backtests_per_day int not null,
  backtest_max_bars int not null,
  strategies text[] not null,
  sweep_max_combos int not null,
  advanced_stats boolean not null
);
alter table public.tier_limits enable row level security;
create policy "tier limits are public" on public.tier_limits for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.tier_limits from anon, authenticated;
insert into public.tier_limits values
 ('free', 0, 10, 30, 1000, 3, 1000, array['sma_cross'], 0, false),
 ('pro', 1, 100, null, 20000, 50, 5000, array['sma_cross','ema_cross','rsi_reversion','donchian_breakout'], 0, true),
 ('elite', 2, 500, null, 100000, 300, 20000, array['sma_cross','ema_cross','rsi_reversion','donchian_breakout'], 100, true);

-- Profiles: one per user, plan fields are written only by the billing webhook RPC
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'free' check (tier in ('free','pro','elite')),
  stripe_customer_id text,
  stripe_subscription_id text,
  subscription_status text,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Effective plan: a paid tier counts only while the subscription is active (3-day grace for late webhooks)
create or replace function public.current_tier() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.tier = 'free' then 'free'
      when p.subscription_status in ('active','trialing')
           and (p.current_period_end is null or p.current_period_end > now() - interval '3 days') then p.tier
      else 'free' end
    from public.profiles p where p.user_id = auth.uid()), 'free')
$$;
revoke execute on function public.current_tier() from public, anon;
grant execute on function public.current_tier() to authenticated;

-- Watchlist
create table public.watchlist_items (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9][A-Z0-9:._!/-]{0,39}$'),
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, symbol)
);
alter table public.watchlist_items enable row level security;
create policy "watchlist select own" on public.watchlist_items for select to authenticated using (user_id = (select auth.uid()));
create policy "watchlist insert own" on public.watchlist_items for insert to authenticated with check (user_id = (select auth.uid()));
create policy "watchlist update own" on public.watchlist_items for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "watchlist delete own" on public.watchlist_items for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.enforce_watchlist_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare lim int; n int;
begin
  select l.watchlist_symbols into lim from public.tier_limits l where l.tier = public.current_tier();
  perform pg_advisory_xact_lock(hashtextextended('wl' || new.user_id::text, 0));
  select count(*) into n from public.watchlist_items w where w.user_id = new.user_id;
  if n >= lim then
    raise exception 'TIER_LIMIT: your plan allows % watchlist symbols', lim using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.enforce_watchlist_limit() from public, anon, authenticated;
create trigger watchlist_limit before insert on public.watchlist_items
  for each row execute function public.enforce_watchlist_limit();

-- Trade journal
create table public.journal_trades (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  market text not null default 'stock' check (market in ('stock','etf','crypto','forex','futures','options','other')),
  symbol text not null check (char_length(symbol) between 1 and 40),
  side text not null check (side in ('long','short')),
  quantity numeric(24,8) not null check (quantity > 0),
  multiplier numeric(24,8) not null default 1 check (multiplier > 0),
  entry_price numeric(24,8) not null check (entry_price > 0),
  exit_price numeric(24,8) check (exit_price > 0),
  stop_price numeric(24,8) check (stop_price > 0),
  fees numeric(24,8) not null default 0 check (fees >= 0),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  setup text check (char_length(setup) <= 60),
  notes text check (char_length(notes) <= 2000),
  pnl numeric generated always as (
    case when exit_price is null then null
    else (exit_price - entry_price) * (case when side = 'long' then 1 else -1 end) * quantity * multiplier - fees end) stored,
  r_multiple numeric generated always as (
    case when exit_price is null or stop_price is null or stop_price = entry_price then null
    else ((exit_price - entry_price) * (case when side = 'long' then 1 else -1 end)) / abs(entry_price - stop_price) end) stored,
  created_at timestamptz not null default now()
);
create index journal_trades_user_opened on public.journal_trades (user_id, opened_at desc);
alter table public.journal_trades enable row level security;
create policy "journal select own" on public.journal_trades for select to authenticated using (user_id = (select auth.uid()));
create policy "journal insert own" on public.journal_trades for insert to authenticated with check (user_id = (select auth.uid()));
create policy "journal update own" on public.journal_trades for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "journal delete own" on public.journal_trades for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.enforce_journal_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l public.tier_limits; n_month int; n_total int;
begin
  new.created_at := now();
  select * into l from public.tier_limits where tier = public.current_tier();
  perform pg_advisory_xact_lock(hashtextextended('jr' || new.user_id::text, 0));
  select count(*) into n_total from public.journal_trades j where j.user_id = new.user_id;
  if n_total >= l.journal_trades_total then
    raise exception 'TIER_LIMIT: your plan allows % journal trades in total', l.journal_trades_total using errcode = 'P0001';
  end if;
  if l.journal_trades_per_month is not null then
    select count(*) into n_month from public.journal_trades j
      where j.user_id = new.user_id and j.created_at >= date_trunc('month', now());
    if n_month >= l.journal_trades_per_month then
      raise exception 'TIER_LIMIT: your plan allows % new journal trades per month', l.journal_trades_per_month using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.enforce_journal_limit() from public, anon, authenticated;
create trigger journal_limit before insert on public.journal_trades
  for each row execute function public.enforce_journal_limit();

create or replace function public.journal_keep_created_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.created_at := old.created_at; return new; end $$;
revoke execute on function public.journal_keep_created_at() from public, anon, authenticated;
create trigger journal_keep_created before update on public.journal_trades
  for each row execute function public.journal_keep_created_at();

-- Advanced analytics (Pro and Elite only)
create or replace function public.journal_advanced_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); adv boolean; res jsonb;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = 'P0001'; end if;
  select l.advanced_stats into adv from public.tier_limits l where l.tier = public.current_tier();
  if not coalesce(adv, false) then
    raise exception 'TIER_REQUIRED: advanced analytics are part of Pro and Elite' using errcode = 'P0001';
  end if;
  with c as (
    select * from public.journal_trades where user_id = uid and pnl is not null
  ), eq as (
    select id, coalesce(closed_at, opened_at) as k, pnl,
           sum(pnl) over (order by coalesce(closed_at, opened_at), id) as cum
    from c
  ), dd as (
    select k, cum, greatest(0, max(cum) over (order by k, id rows between unbounded preceding and current row)) as peak from eq
  )
  select jsonb_build_object(
    'closed_trades', (select count(*) from c),
    'expectancy', (select round(avg(pnl), 2) from c),
    'profit_factor', (select round(sum(pnl) filter (where pnl > 0) / nullif(abs(sum(pnl) filter (where pnl < 0)), 0), 2) from c),
    'avg_win', (select round(avg(pnl) filter (where pnl > 0), 2) from c),
    'avg_loss', (select round(avg(pnl) filter (where pnl < 0), 2) from c),
    'avg_r', (select round(avg(r_multiple), 2) from c),
    'max_drawdown', (select round(coalesce(max(peak - cum), 0), 2) from dd),
    'by_setup', coalesce((select jsonb_agg(jsonb_build_object('key', s, 'trades', n, 'win_rate', wr, 'pnl', p, 'avg_r', ar) order by p desc)
        from (select coalesce(nullif(setup, ''), '(none)') s, count(*) n, round(avg((pnl > 0)::int) * 100, 1) wr, round(sum(pnl), 2) p, round(avg(r_multiple), 2) ar from c group by 1) q), '[]'::jsonb),
    'by_symbol', coalesce((select jsonb_agg(jsonb_build_object('key', s, 'trades', n, 'win_rate', wr, 'pnl', p, 'avg_r', ar) order by p desc)
        from (select upper(symbol) s, count(*) n, round(avg((pnl > 0)::int) * 100, 1) wr, round(sum(pnl), 2) p, round(avg(r_multiple), 2) ar from c group by 1) q), '[]'::jsonb),
    'by_weekday', coalesce((select jsonb_agg(jsonb_build_object('key', d, 'trades', n, 'win_rate', wr, 'pnl', p) order by d)
        from (select extract(isodow from opened_at)::int d, count(*) n, round(avg((pnl > 0)::int) * 100, 1) wr, round(sum(pnl), 2) p from c group by 1) q), '[]'::jsonb),
    'equity_curve', coalesce((select jsonb_agg(jsonb_build_array(k, round(cum, 2)) order by k) from (select k, cum from eq order by k desc limit 1000) z), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke execute on function public.journal_advanced_stats() from public, anon;
grant execute on function public.journal_advanced_stats() to authenticated;

-- Backtest quota (called by the API Worker with the user's own token)
create table public.backtest_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  strategy text not null,
  bars int not null,
  combos int not null default 1,
  created_at timestamptz not null default now()
);
create index backtest_runs_user_time on public.backtest_runs (user_id, created_at desc);
alter table public.backtest_runs enable row level security;
create policy "backtest runs select own" on public.backtest_runs for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.backtest_runs from anon, authenticated;

create or replace function public.consume_backtest_run(p_strategy text, p_bars int, p_combos int default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t text; l public.tier_limits; n int;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = 'P0001'; end if;
  t := public.current_tier();
  select * into l from public.tier_limits where tier = t;
  if not (p_strategy = any(l.strategies)) then
    raise exception 'TIER_REQUIRED: the % strategy is part of Pro and Elite', p_strategy using errcode = 'P0001';
  end if;
  if p_bars is null or p_bars < 30 then raise exception 'BAD_INPUT: at least 30 bars are needed' using errcode = 'P0001'; end if;
  if p_bars > l.backtest_max_bars then
    raise exception 'TIER_LIMIT: your plan allows % bars per backtest', l.backtest_max_bars using errcode = 'P0001';
  end if;
  if coalesce(p_combos, 1) > 1 and p_combos > l.sweep_max_combos then
    raise exception 'TIER_REQUIRED: parameter sweeps of up to % combinations are part of Elite', 100 using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bt' || uid::text, 0));
  select count(*) into n from public.backtest_runs r where r.user_id = uid and r.created_at > now() - interval '24 hours';
  if n >= l.backtests_per_day then
    raise exception 'TIER_LIMIT: your plan allows % backtests per 24 hours', l.backtests_per_day using errcode = 'P0001';
  end if;
  insert into public.backtest_runs(user_id, strategy, bars, combos) values (uid, p_strategy, p_bars, coalesce(p_combos, 1));
  return jsonb_build_object('tier', t, 'remaining', l.backtests_per_day - n - 1);
end $$;
revoke execute on function public.consume_backtest_run(text, int, int) from public, anon;
grant execute on function public.consume_backtest_run(text, int, int) to authenticated;

-- Billing webhook writes the plan. Only callers holding the Worker's secret (hash stored in private.app_secrets) can use it.
create or replace function public.apply_subscription(p_secret text, p_user uuid, p_tier text, p_customer text,
  p_subscription text, p_status text, p_period_end timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_secret is null or length(p_secret) < 32 or not exists (
     select 1 from private.app_secrets s where s.name = 'billing_webhook' and s.sha256 = extensions.digest(p_secret, 'sha256')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_tier not in ('free','pro','elite') then raise exception 'BAD_TIER' using errcode = 'P0001'; end if;
  update public.profiles set tier = p_tier,
    stripe_customer_id = coalesce(p_customer, stripe_customer_id),
    stripe_subscription_id = coalesce(p_subscription, stripe_subscription_id),
    subscription_status = p_status, current_period_end = p_period_end, updated_at = now()
  where user_id = p_user;
  return found;
end $$;
revoke execute on function public.apply_subscription(text, uuid, text, text, text, text, timestamptz) from public, authenticated;
grant execute on function public.apply_subscription(text, uuid, text, text, text, text, timestamptz) to anon;

-- Account deletion (privacy): a signed-in user can delete their own account and all their rows
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode = 'P0001'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
