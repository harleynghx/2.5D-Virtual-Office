-- Live Krusty Kash earning & multiplier configuration table + admin RPC
begin;

create table if not exists public.krusty_kash_config (
  id integer primary key default 1 check (id = 1),
  config jsonb not null default '{"globalMultiplier":1,"eventLabel":"","sources":{"duel_win":{"enabled":true,"baseAmount":1,"multiplier":1}}}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.krusty_kash_config (id)
values (1)
on conflict (id) do nothing;

alter table public.krusty_kash_config enable row level security;

drop policy if exists "krusty_kash_config_select_authenticated" on public.krusty_kash_config;
create policy "krusty_kash_config_select_authenticated"
  on public.krusty_kash_config for select
  to authenticated
  using (true);

do $$
begin
  alter publication supabase_realtime add table public.krusty_kash_config;
exception when duplicate_object then null;
end $$;

do $$
declare
  v_con name;
begin
  for v_con in
    select conname from pg_constraint
    where conrelid = 'public.krusty_kash_awards'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%amount%'
  loop
    execute format('alter table public.krusty_kash_awards drop constraint %I', v_con);
  end loop;
end $$;

alter table public.krusty_kash_awards
  add constraint krusty_kash_awards_amount_check check (amount between 0 and 1000);

create or replace function public.set_krusty_kash_config(p_config jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_global_mult numeric;
  v_event_label text;
  v_duel_obj jsonb;
  v_duel_enabled boolean;
  v_duel_base integer;
  v_duel_mult numeric;
  v_clean jsonb;
  v_updated_at timestamptz;
begin
  if v_uid is null or not public.is_admin(v_uid) then
    raise exception 'Only admins can update Krusty Kash configuration';
  end if;

  v_global_mult := coalesce(
    case
      when jsonb_typeof(p_config->'globalMultiplier') = 'number'
        then (p_config->>'globalMultiplier')::numeric
      else 1
    end,
    1
  );
  v_global_mult := round(greatest(0.5, least(10, v_global_mult)), 2);

  v_event_label := left(trim(coalesce(p_config->>'eventLabel', '')), 32);

  v_duel_obj := coalesce(p_config->'sources'->'duel_win', '{}'::jsonb);
  v_duel_enabled := case
    when jsonb_typeof(v_duel_obj->'enabled') = 'boolean'
      then (v_duel_obj->>'enabled')::boolean
    else true
  end;
  v_duel_base := coalesce(
    case
      when jsonb_typeof(v_duel_obj->'baseAmount') = 'number'
        then round((v_duel_obj->>'baseAmount')::numeric)::integer
      else 1
    end,
    1
  );
  v_duel_base := greatest(0, least(100, v_duel_base));
  v_duel_mult := coalesce(
    case
      when jsonb_typeof(v_duel_obj->'multiplier') = 'number'
        then (v_duel_obj->>'multiplier')::numeric
      else 1
    end,
    1
  );
  v_duel_mult := round(greatest(0.5, least(10, v_duel_mult)), 2);

  v_clean := jsonb_build_object(
    'globalMultiplier', v_global_mult,
    'eventLabel', v_event_label,
    'sources', jsonb_build_object(
      'duel_win', jsonb_build_object(
        'enabled', v_duel_enabled,
        'baseAmount', v_duel_base,
        'multiplier', v_duel_mult
      )
    )
  );

  insert into public.krusty_kash_config (id, config, updated_by, updated_at)
  values (1, v_clean, v_uid, now())
  on conflict (id) do update
    set config = excluded.config,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
  returning updated_at into v_updated_at;

  return v_clean || jsonb_build_object('updatedAt', v_updated_at);
end;
$$;

revoke all on function public.set_krusty_kash_config(jsonb) from public, anon;
grant execute on function public.set_krusty_kash_config(jsonb) to authenticated;

create or replace function public.award_duel_krusty_kash(
  p_duel_id text,
  p_reason text default 'ko'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_duel_id text := trim(coalesce(p_duel_id, ''));
  v_reason text := case
    when p_reason in ('ko', 'forfeit', 'disconnect') then p_reason
    else 'ko'
  end;
  v_cfg jsonb;
  v_duel_obj jsonb;
  v_enabled boolean;
  v_base integer;
  v_source_mult numeric;
  v_global_mult numeric;
  v_amount integer;
  v_inserted text;
  v_balance integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_duel_id) < 4 or char_length(v_duel_id) > 96 then
    raise exception 'Invalid duel id';
  end if;

  select config into v_cfg from public.krusty_kash_config where id = 1;
  v_cfg := coalesce(v_cfg, '{}'::jsonb);
  v_duel_obj := coalesce(v_cfg->'sources'->'duel_win', '{}'::jsonb);

  v_enabled := case
    when jsonb_typeof(v_duel_obj->'enabled') = 'boolean'
      then (v_duel_obj->>'enabled')::boolean
    else true
  end;
  v_base := coalesce(
    case
      when jsonb_typeof(v_duel_obj->'baseAmount') = 'number'
        then round((v_duel_obj->>'baseAmount')::numeric)::integer
      else 1
    end,
    1
  );
  v_source_mult := coalesce(
    case
      when jsonb_typeof(v_duel_obj->'multiplier') = 'number'
        then (v_duel_obj->>'multiplier')::numeric
      else 1
    end,
    1
  );
  v_global_mult := coalesce(
    case
      when jsonb_typeof(v_cfg->'globalMultiplier') = 'number'
        then (v_cfg->>'globalMultiplier')::numeric
      else 1
    end,
    1
  );

  v_amount := case
    when not v_enabled or v_base <= 0 then 0
    else greatest(0, least(1000, round(v_base * v_source_mult * v_global_mult)::integer))
  end;

  if v_amount <= 0 then
    select krusty_kash into v_balance from public.profiles where id = v_uid;
    return jsonb_build_object('awarded', false, 'amount', 0, 'balance', coalesce(v_balance, 0));
  end if;

  insert into public.krusty_kash_awards (duel_id, winner_id, reason, amount)
  values (v_duel_id, v_uid, v_reason, v_amount)
  on conflict (duel_id) do nothing
  returning duel_id into v_inserted;

  if v_inserted is not null then
    perform set_config('app.allow_krusty_kash_update', 'on', true);
    update public.profiles
    set krusty_kash = krusty_kash + v_amount,
        updated_at = now()
    where id = v_uid
    returning krusty_kash into v_balance;

    return jsonb_build_object('awarded', true, 'amount', v_amount, 'balance', coalesce(v_balance, 0));
  end if;

  select krusty_kash into v_balance
  from public.profiles
  where id = v_uid;

  return jsonb_build_object('awarded', false, 'amount', 0, 'balance', coalesce(v_balance, 0));
end;
$$;

revoke all on function public.award_duel_krusty_kash(text, text) from public, anon;
grant execute on function public.award_duel_krusty_kash(text, text) to authenticated;

commit;
