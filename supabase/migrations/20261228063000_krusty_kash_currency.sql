-- Ultra-rare Krusty Kash currency on profiles + idempotent duel reward ledger
begin;

alter table public.profiles
  add column if not exists krusty_kash integer not null default 0 check (krusty_kash >= 0);

create or replace function public.protect_krusty_kash()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.krusty_kash is distinct from old.krusty_kash then
    if auth.uid() is not null
       and current_setting('app.allow_krusty_kash_update', true) is distinct from 'on' then
      new.krusty_kash := old.krusty_kash;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_krusty_kash on public.profiles;
create trigger trg_protect_krusty_kash
before update on public.profiles
for each row execute function public.protect_krusty_kash();

revoke all on function public.protect_krusty_kash() from public, anon, authenticated;

create table if not exists public.krusty_kash_awards (
  duel_id text primary key check (char_length(trim(duel_id)) between 4 and 96),
  winner_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null default 'ko' check (reason in ('ko', 'forfeit', 'disconnect')),
  amount integer not null default 1 check (amount = 1),
  created_at timestamptz not null default now()
);

create index if not exists idx_krusty_kash_awards_winner
  on public.krusty_kash_awards(winner_id, created_at desc);

alter table public.krusty_kash_awards enable row level security;

drop policy if exists "krusty_kash_awards_select_authenticated" on public.krusty_kash_awards;
create policy "krusty_kash_awards_select_authenticated"
  on public.krusty_kash_awards for select
  to authenticated
  using (true);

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
  v_inserted text;
  v_balance integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_duel_id) < 4 or char_length(v_duel_id) > 96 then
    raise exception 'Invalid duel id';
  end if;

  insert into public.krusty_kash_awards (duel_id, winner_id, reason, amount)
  values (v_duel_id, v_uid, v_reason, 1)
  on conflict (duel_id) do nothing
  returning duel_id into v_inserted;

  if v_inserted is not null then
    perform set_config('app.allow_krusty_kash_update', 'on', true);
    update public.profiles
    set krusty_kash = krusty_kash + 1,
        updated_at = now()
    where id = v_uid
    returning krusty_kash into v_balance;

    return jsonb_build_object('awarded', true, 'balance', coalesce(v_balance, 0));
  end if;

  select krusty_kash into v_balance
  from public.profiles
  where id = v_uid;

  return jsonb_build_object('awarded', false, 'balance', coalesce(v_balance, 0));
end;
$$;

revoke all on function public.award_duel_krusty_kash(text, text) from public, anon;
grant execute on function public.award_duel_krusty_kash(text, text) to authenticated;

commit;
