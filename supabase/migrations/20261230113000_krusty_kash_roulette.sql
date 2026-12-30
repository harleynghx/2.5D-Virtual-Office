-- Krusty Kash roulette wager ledger + atomic server-authoritative spin RPC
begin;

create table if not exists public.krusty_kash_wagers (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  game text not null default 'roulette' check (game in ('roulette')),
  bet_type text not null check (
    bet_type in (
      'red', 'black', 'even', 'odd', 'low', 'high',
      'dozen_1', 'dozen_2', 'dozen_3', 'green', 'number'
    )
  ),
  bet_number integer check (bet_number is null or bet_number between 0 and 36),
  bet_amount integer not null check (bet_amount between 1 and 1000),
  result_pocket integer not null check (result_pocket between 0 and 36),
  result_color text not null check (result_color in ('green', 'red', 'black')),
  multiplier integer not null check (multiplier in (0, 2, 3, 36)),
  payout integer not null check (payout >= 0),
  net_change integer not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_krusty_kash_wagers_user_created
  on public.krusty_kash_wagers(user_id, created_at desc);

alter table public.krusty_kash_wagers enable row level security;

drop policy if exists "krusty_kash_wagers_select_own" on public.krusty_kash_wagers;
create policy "krusty_kash_wagers_select_own"
  on public.krusty_kash_wagers for select
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.spin_krusty_roulette(
  p_bet integer,
  p_bet_type text,
  p_bet_number integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_bet_type text := lower(trim(coalesce(p_bet_type, '')));
  v_bet_num integer := null;
  v_balance integer;
  v_pocket integer;
  v_color text;
  v_won boolean := false;
  v_multiplier integer := 0;
  v_payout integer := 0;
  v_net integer := 0;
  v_new_balance integer;
  v_reds constant integer[] := array[
    1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36
  ];
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_bet is null or p_bet < 1 or p_bet > 1000 then
    raise exception 'Bet must be between 1 and 1000 Krusty Kash';
  end if;

  if v_bet_type not in (
    'red', 'black', 'even', 'odd', 'low', 'high',
    'dozen_1', 'dozen_2', 'dozen_3', 'green', 'number'
  ) then
    raise exception 'Invalid bet type';
  end if;

  if v_bet_type = 'number' then
    if p_bet_number is null or p_bet_number < 0 or p_bet_number > 36 then
      raise exception 'Pick a number between 0 and 36';
    end if;
    v_bet_num := p_bet_number;
  end if;

  select krusty_kash into v_balance
  from public.profiles
  where id = v_uid
  for update;

  if v_balance is null then
    raise exception 'Profile not found';
  end if;

  if v_balance < p_bet then
    raise exception 'Insufficient Krusty Kash';
  end if;

  v_pocket := least(36, greatest(0, floor(random() * 37)::integer));

  if v_pocket = 0 then
    v_color := 'green';
  elsif v_pocket = any(v_reds) then
    v_color := 'red';
  else
    v_color := 'black';
  end if;

  case v_bet_type
    when 'red' then
      v_won := (v_color = 'red');
      if v_won then v_multiplier := 2; end if;
    when 'black' then
      v_won := (v_color = 'black');
      if v_won then v_multiplier := 2; end if;
    when 'even' then
      v_won := (v_pocket > 0 and v_pocket % 2 = 0);
      if v_won then v_multiplier := 2; end if;
    when 'odd' then
      v_won := (v_pocket > 0 and v_pocket % 2 = 1);
      if v_won then v_multiplier := 2; end if;
    when 'low' then
      v_won := (v_pocket between 1 and 18);
      if v_won then v_multiplier := 2; end if;
    when 'high' then
      v_won := (v_pocket between 19 and 36);
      if v_won then v_multiplier := 2; end if;
    when 'dozen_1' then
      v_won := (v_pocket between 1 and 12);
      if v_won then v_multiplier := 3; end if;
    when 'dozen_2' then
      v_won := (v_pocket between 13 and 24);
      if v_won then v_multiplier := 3; end if;
    when 'dozen_3' then
      v_won := (v_pocket between 25 and 36);
      if v_won then v_multiplier := 3; end if;
    when 'green' then
      v_won := (v_pocket = 0);
      if v_won then v_multiplier := 36; end if;
    when 'number' then
      v_won := (v_pocket = v_bet_num);
      if v_won then v_multiplier := 36; end if;
  end case;

  v_payout := p_bet * v_multiplier;
  v_net := v_payout - p_bet;
  v_new_balance := v_balance + v_net;

  perform set_config('app.allow_krusty_kash_update', 'on', true);
  update public.profiles
  set krusty_kash = v_new_balance,
      updated_at = now()
  where id = v_uid;

  insert into public.krusty_kash_wagers (
    user_id, game, bet_type, bet_number, bet_amount,
    result_pocket, result_color, multiplier, payout, net_change
  ) values (
    v_uid, 'roulette', v_bet_type, v_bet_num, p_bet,
    v_pocket, v_color, v_multiplier, v_payout, v_net
  );

  return jsonb_build_object(
    'pocket', v_pocket,
    'color', v_color,
    'won', v_won,
    'multiplier', v_multiplier,
    'bet', p_bet,
    'payout', v_payout,
    'net', v_net,
    'balance', v_new_balance
  );
end;
$$;

revoke all on function public.spin_krusty_roulette(integer, text, integer) from public, anon;
grant execute on function public.spin_krusty_roulette(integer, text, integer) to authenticated;

commit;
