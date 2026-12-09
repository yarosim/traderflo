-- Strategy Desk (paper-trading rule sets + replay quotas). Limits enforced in the database.
alter table public.tier_limits
  add column if not exists rule_sets_max int,               -- null = unlimited
  add column if not exists desk_rule_types text[],
  add column if not exists desk_csv boolean,
  add column if not exists desk_max_bars int,
  add column if not exists desk_runs_per_day int,
  add column if not exists desk_sweep_max int,
  add column if not exists desk_compare_max int;
update public.tier_limits set rule_sets_max = 1,
  desk_rule_types = array['copy_trigger','floor','sizing','stop','take_profit','time_limits'],
  desk_csv = false, desk_max_bars = 2000, desk_runs_per_day = 20, desk_sweep_max = 0, desk_compare_max = 1 where tier = 'free';
update public.tier_limits set rule_sets_max = 10,
  desk_rule_types = array['copy_trigger','floor','sizing','stop','take_profit','trail','headline','time_limits'],
  desk_csv = true, desk_max_bars = 10000, desk_runs_per_day = 100, desk_sweep_max = 0, desk_compare_max = 1 where tier = 'pro';
update public.tier_limits set rule_sets_max = null,
  desk_rule_types = array['copy_trigger','floor','sizing','stop','take_profit','trail','headline','time_limits'],
  desk_csv = true, desk_max_bars = 25000, desk_runs_per_day = 500, desk_sweep_max = 100, desk_compare_max = 5 where tier = 'elite';
alter table public.tier_limits
  alter column desk_rule_types set not null, alter column desk_csv set not null, alter column desk_max_bars set not null,
  alter column desk_runs_per_day set not null, alter column desk_sweep_max set not null, alter column desk_compare_max set not null;

create table public.rule_sets (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  preset text not null default 'custom' check (preset in ('custom','conservative','aggressive_example')),
  rules jsonb not null check (jsonb_typeof(rules) = 'object' and pg_column_size(rules) < 16384),
  risk_ack boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
alter table public.rule_sets enable row level security;
create policy "rule sets select own" on public.rule_sets for select to authenticated using (user_id = (select auth.uid()));
create policy "rule sets insert own" on public.rule_sets for insert to authenticated with check (user_id = (select auth.uid()));
create policy "rule sets update own" on public.rule_sets for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "rule sets delete own" on public.rule_sets for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.enforce_rule_set_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l public.tier_limits; n int; k text;
  all_types text[] := array['copy_trigger','floor','sizing','stop','take_profit','trail','headline','time_limits'];
begin
  select * into l from public.tier_limits where tier = public.current_tier();
  if tg_op = 'INSERT' then
    new.created_at := now();
    perform pg_advisory_xact_lock(hashtextextended('rs' || new.user_id::text, 0));
    select count(*) into n from public.rule_sets r where r.user_id = new.user_id;
    if l.rule_sets_max is not null and n >= l.rule_sets_max then
      raise exception 'TIER_LIMIT: your plan allows % saved rule set(s)', l.rule_sets_max using errcode = 'P0001';
    end if;
  else
    new.created_at := old.created_at;
  end if;
  for k in select key from jsonb_each(new.rules) loop
    if not (k = any(all_types)) then raise exception 'BAD_INPUT: unknown rule type %', k using errcode = 'P0001'; end if;
  end loop;
  for k in select key from jsonb_each(new.rules) where jsonb_typeof(value) = 'object' and coalesce((value->>'enabled')::boolean, false) loop
    if not (k = any(l.desk_rule_types)) then
      raise exception 'TIER_REQUIRED: the % rule is part of Pro and Elite', replace(k, '_', ' ') using errcode = 'P0001';
    end if;
  end loop;
  if new.preset = 'aggressive_example' and not new.risk_ack then
    raise exception 'BAD_INPUT: tick the high-risk acknowledgment to save the aggressive example' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.enforce_rule_set_limits() from public, anon, authenticated;
create trigger rule_set_limits before insert or update on public.rule_sets
  for each row execute function public.enforce_rule_set_limits();

create table public.desk_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null check (source in ('demo','csv')),
  bars int not null,
  sets int not null default 1,
  combos int not null default 1,
  created_at timestamptz not null default now()
);
create index desk_runs_user_time on public.desk_runs (user_id, created_at desc);
alter table public.desk_runs enable row level security;
create policy "desk runs select own" on public.desk_runs for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete, truncate on public.desk_runs from anon, authenticated;

create or replace function public.consume_desk_run(p_source text, p_bars int, p_rule_types text[], p_combos int default 1, p_sets int default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t text; l public.tier_limits; n int; k text;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = 'P0001'; end if;
  t := public.current_tier();
  select * into l from public.tier_limits where tier = t;
  if p_source not in ('demo','csv') then raise exception 'BAD_INPUT: unknown data source' using errcode = 'P0001'; end if;
  if p_source = 'csv' and not l.desk_csv then raise exception 'TIER_REQUIRED: replaying your own CSV is part of Pro and Elite' using errcode = 'P0001'; end if;
  if p_bars is null or p_bars < 30 then raise exception 'BAD_INPUT: at least 30 bars are needed' using errcode = 'P0001'; end if;
  if p_bars > l.desk_max_bars then raise exception 'TIER_LIMIT: your plan allows % bars per replay', l.desk_max_bars using errcode = 'P0001'; end if;
  foreach k in array coalesce(p_rule_types, array[]::text[]) loop
    if not (k = any(l.desk_rule_types)) then raise exception 'TIER_REQUIRED: the % rule is part of Pro and Elite', replace(k, '_', ' ') using errcode = 'P0001'; end if;
  end loop;
  if coalesce(p_combos, 1) > 1 and p_combos > l.desk_sweep_max then
    raise exception 'TIER_REQUIRED: rule sweeps of up to 100 combinations are part of Elite' using errcode = 'P0001';
  end if;
  if coalesce(p_sets, 1) > l.desk_compare_max then
    raise exception 'TIER_REQUIRED: comparing up to 5 rule sets at once is part of Elite' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('dr' || uid::text, 0));
  select count(*) into n from public.desk_runs r where r.user_id = uid and r.created_at > now() - interval '24 hours';
  if n >= l.desk_runs_per_day then raise exception 'TIER_LIMIT: your plan allows % replays per 24 hours', l.desk_runs_per_day using errcode = 'P0001'; end if;
  insert into public.desk_runs(user_id, source, bars, sets, combos) values (uid, p_source, p_bars, coalesce(p_sets, 1), coalesce(p_combos, 1));
  return jsonb_build_object('tier', t, 'remaining', l.desk_runs_per_day - n - 1);
end $$;
revoke execute on function public.consume_desk_run(text, int, text[], int, int) from public, anon;
grant execute on function public.consume_desk_run(text, int, text[], int, int) to authenticated;
