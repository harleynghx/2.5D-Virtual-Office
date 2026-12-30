-- ============================================================================
-- 2.5D-Virtual-Office — Supabase Free Tier Schema & RLS Policies
-- Clean-room schema with server-side invite code check, atomic first-user
-- admin promotion, anti-role-escalation trigger, and 500-stroke auto-pruning.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Workspace settings (invite code lives strictly server-side; zero client access)
create table if not exists public.workspace_settings (
  id integer primary key default 1 check (id = 1),
  invite_code text null,
  updated_at timestamptz not null default now()
);

insert into public.workspace_settings (id, invite_code)
values (1, null)
on conflict (id) do nothing;

alter table public.workspace_settings enable row level security;
-- Intentionally NO RLS policies on workspace_settings so anon/authenticated clients
-- can never read or mutate the invite_code directly.
-- To set an invite code from the Supabase SQL Editor:
--   update public.workspace_settings set invite_code = 'YOUR-SECRET-CODE' where id = 1;

-- 2. User profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 32),
  role_title text not null default 'Team Member' check (char_length(role_title) <= 40),
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  avatar jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Helper functions to check roles without triggering RLS recursion
create or replace function public.is_owner(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.role = 'owner'
  );
$$;

create or replace function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = uid and p.role in ('owner', 'admin')
  );
$$;

-- Atomic first-registered-user auto-owner trigger
create or replace function public.enforce_first_admin_on_profiles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  profile_count bigint;
begin
  perform pg_advisory_xact_lock(hashtext('virtual_office_profiles_init'));
  select count(*) into profile_count from public.profiles;
  if profile_count = 0 then
    new.role := 'owner';
  else
    new.role := 'member';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_first_admin on public.profiles;
create trigger trg_profiles_first_admin
before insert on public.profiles
for each row execute function public.enforce_first_admin_on_profiles();

-- Prevent members/admins from escalating roles via direct UPDATE
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if auth.uid() is not null then
      if not public.is_owner(auth.uid())
         or old.role = 'owner'
         or new.role not in ('admin', 'member') then
        raise exception 'Only workspace owners can modify admin/member roles';
      end if;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_prevent_role_escalation on public.profiles;
create trigger trg_profiles_prevent_role_escalation
before update on public.profiles
for each row execute function public.prevent_role_escalation();

-- Onboarding RPC: validates invite_code server-side before inserting profile
create or replace function public.create_profile_with_invite(
  p_display_name text,
  p_role_title text,
  p_avatar jsonb,
  p_invite_code text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_required_code text;
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if found then
    return v_profile;
  end if;

  select invite_code into v_required_code from public.workspace_settings where id = 1;
  if v_required_code is not null and length(trim(v_required_code)) > 0 then
    if coalesce(trim(p_invite_code), '') <> trim(v_required_code) then
      raise exception 'Invalid workspace invite code';
    end if;
  end if;

  insert into public.profiles (id, display_name, role_title, role, avatar)
  values (
    v_uid,
    left(trim(coalesce(nullif(p_display_name, ''), 'Teammate')), 32),
    left(trim(coalesce(nullif(p_role_title, ''), 'Team Member')), 40),
    'member',
    coalesce(p_avatar, '{}'::jsonb)
  )
  returning * into v_profile;

  return v_profile;
end;
$$;

revoke all on function public.is_owner(uuid) from public, anon;
grant execute on function public.is_owner(uuid) to authenticated;

revoke all on function public.is_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid) to authenticated;

revoke all on function public.create_profile_with_invite(text, text, jsonb, text) from public, anon;
grant execute on function public.create_profile_with_invite(text, text, jsonb, text) to authenticated;

-- Owner-only RPC to promote/demote team members
create or replace function public.set_user_role(
  p_target_user_id uuid,
  p_new_role text
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_target public.profiles;
  v_updated public.profiles;
begin
  if v_uid is null or not public.is_owner(v_uid) then
    raise exception 'Only workspace owners can modify user roles';
  end if;

  if p_new_role not in ('admin', 'member') then
    raise exception 'Invalid role: must be admin or member';
  end if;

  if p_target_user_id = v_uid then
    raise exception 'Cannot change your own owner role';
  end if;

  select * into v_target from public.profiles where id = p_target_user_id;
  if not found then
    raise exception 'User profile not found';
  end if;

  if v_target.role = 'owner' then
    raise exception 'Cannot change the workspace owner role';
  end if;

  update public.profiles
  set role = p_new_role, updated_at = now()
  where id = p_target_user_id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.set_user_role(uuid, text) from public, anon;
grant execute on function public.set_user_role(uuid, text) to authenticated;

-- Admin/Owner RPCs for invite code management
create or replace function public.get_workspace_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_uid is null or not public.is_admin(v_uid) then
    raise exception 'Only admins can view invite code';
  end if;

  select invite_code into v_code from public.workspace_settings where id = 1;
  return v_code;
end;
$$;

revoke all on function public.get_workspace_invite_code() from public, anon;
grant execute on function public.get_workspace_invite_code() to authenticated;

create or replace function public.set_workspace_invite_code(
  p_invite_code text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
begin
  if v_uid is null or not public.is_admin(v_uid) then
    raise exception 'Only admins can update invite code';
  end if;

  v_code := left(nullif(trim(coalesce(p_invite_code, '')), ''), 64);

  insert into public.workspace_settings (id, invite_code, updated_at)
  values (1, v_code, now())
  on conflict (id) do update
    set invite_code = excluded.invite_code,
        updated_at = excluded.updated_at;

  return v_code;
end;
$$;

revoke all on function public.set_workspace_invite_code(text) from public, anon;
grant execute on function public.set_workspace_invite_code(text) to authenticated;

create policy "profiles_select_authenticated"
on public.profiles for select
to authenticated
using (true);

-- Block direct inserts; must use create_profile_with_invite RPC
create policy "profiles_insert_via_rpc_only"
on public.profiles for insert
to authenticated
with check (false);

create policy "profiles_update_own"
on public.profiles for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

-- 3. Office layouts (global layout; admin-only writes)
create table if not exists public.office_layouts (
  id text primary key default 'main',
  layout jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.office_layouts enable row level security;

create policy "layouts_select_authenticated"
on public.office_layouts for select
to authenticated
using (true);

create policy "layouts_admin_insert"
on public.office_layouts for insert
to authenticated
with check (public.is_admin(auth.uid()));

create policy "layouts_admin_update"
on public.office_layouts for update
to authenticated
using (public.is_admin(auth.uid()))
with check (public.is_admin(auth.uid()));

create policy "layouts_admin_delete"
on public.office_layouts for delete
to authenticated
using (public.is_admin(auth.uid()));

-- 4. Desk assignments (one user per desk, one desk per user)
create table if not exists public.desk_assignments (
  desk_id text primary key,
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  owner_name text not null,
  claimed_at timestamptz not null default now()
);

alter table public.desk_assignments enable row level security;

create policy "desk_assignments_select"
on public.desk_assignments for select
to authenticated
using (true);

create policy "desk_assignments_insert_own"
on public.desk_assignments for insert
to authenticated
with check (auth.uid() = user_id);

create policy "desk_assignments_update_own"
on public.desk_assignments for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "desk_assignments_delete_own_or_admin"
on public.desk_assignments for delete
to authenticated
using (auth.uid() = user_id or public.is_admin(auth.uid()));

-- 5. Personal desk customizations (member can edit only their own claimed desk)
create table if not exists public.desk_customizations (
  desk_id text primary key references public.desk_assignments(desk_id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  config jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.desk_customizations enable row level security;

create policy "desk_custom_select"
on public.desk_customizations for select
to authenticated
using (true);

create policy "desk_custom_insert_own_claimed"
on public.desk_customizations for insert
to authenticated
with check (
  auth.uid() = owner_id
  and exists (
    select 1 from public.desk_assignments da
    where da.desk_id = desk_customizations.desk_id
      and da.user_id = auth.uid()
  )
);

create policy "desk_custom_update_own_claimed"
on public.desk_customizations for update
to authenticated
using (
  auth.uid() = owner_id
  and exists (
    select 1 from public.desk_assignments da
    where da.desk_id = desk_customizations.desk_id
      and da.user_id = auth.uid()
  )
)
with check (auth.uid() = owner_id);

create policy "desk_custom_delete_own"
on public.desk_customizations for delete
to authenticated
using (auth.uid() = owner_id or public.is_admin(auth.uid()));

-- 6. Team chat messages
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  author_color text not null default '#38bdf8',
  text text not null check (char_length(trim(text)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_created_at on public.chat_messages(created_at desc);
alter table public.chat_messages enable row level security;

create policy "chat_select_authenticated"
on public.chat_messages for select
to authenticated
using (true);

create policy "chat_insert_own"
on public.chat_messages for insert
to authenticated
with check (auth.uid() = user_id);

create policy "chat_delete_own_or_admin"
on public.chat_messages for delete
to authenticated
using ((select auth.uid()) = user_id or public.is_admin((select auth.uid())));

-- 7. Shared whiteboard strokes (individual rows + 500-row cap trigger)
create table if not exists public.whiteboard_strokes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  color text not null,
  width integer not null check (width between 1 and 32),
  points jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_wb_strokes_created_at on public.whiteboard_strokes(created_at desc);
alter table public.whiteboard_strokes enable row level security;

create or replace function public.prune_whiteboard_strokes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.whiteboard_strokes
  where id in (
    select id from public.whiteboard_strokes
    order by created_at desc
    offset 500
  );
  return null;
end;
$$;

drop trigger if exists trg_prune_whiteboard_strokes on public.whiteboard_strokes;
create trigger trg_prune_whiteboard_strokes
after insert on public.whiteboard_strokes
for each statement execute function public.prune_whiteboard_strokes();

create policy "wb_strokes_select"
on public.whiteboard_strokes for select
to authenticated
using (true);

create policy "wb_strokes_insert_own"
on public.whiteboard_strokes for insert
to authenticated
with check (auth.uid() = user_id);

create policy "wb_strokes_delete_admin"
on public.whiteboard_strokes for delete
to authenticated
using (public.is_admin((select auth.uid())));

-- 8. Shared whiteboard sticky notes
create table if not exists public.whiteboard_stickies (
  id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  text text not null check (char_length(text) <= 200),
  color text not null default '#fef08a',
  x integer not null default 40,
  y integer not null default 40,
  updated_at timestamptz not null default now()
);

alter table public.whiteboard_stickies enable row level security;

create policy "wb_stickies_select"
on public.whiteboard_stickies for select
to authenticated
using (true);

create policy "wb_stickies_insert_own"
on public.whiteboard_stickies for insert
to authenticated
with check (auth.uid() = user_id);

create policy "wb_stickies_update_authenticated"
on public.whiteboard_stickies for update
to authenticated
using (true)
with check (true);

create policy "wb_stickies_delete_authenticated"
on public.whiteboard_stickies for delete
to authenticated
using (true);

-- 9. Dartboard high scores
create table if not exists public.dart_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  player_name text not null,
  score integer not null check (score between 0 and 180),
  created_at timestamptz not null default now()
);

create index if not exists idx_dart_scores_top on public.dart_scores(score desc, created_at desc);
alter table public.dart_scores enable row level security;

create policy "dart_scores_select"
on public.dart_scores for select
to authenticated
using (true);

create policy "dart_scores_insert_own"
on public.dart_scores for insert
to authenticated
with check (auth.uid() = user_id);

-- 10. Realtime publication for persistent cold-path tables
do $$
begin
  alter publication supabase_realtime add table public.office_layouts;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.desk_assignments;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.desk_customizations;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.whiteboard_strokes;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.whiteboard_stickies;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.dart_scores;
exception when duplicate_object then null;
end $$;

-- ============================================================================
-- Owner-only superhero avatar skins
-- ============================================================================
create or replace function public.protect_avatar_skin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
begin
  if auth.uid() is null then
    return new;
  end if;

  select role into caller_role
  from public.profiles
  where id = auth.uid();

  if caller_role = 'owner' then
    return new;
  end if;

  if old.avatar ? 'skin' then
    new.avatar := jsonb_set(coalesce(new.avatar, '{}'::jsonb), '{skin}', old.avatar->'skin', true);
  else
    new.avatar := coalesce(new.avatar, '{}'::jsonb) - 'skin';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_avatar_skin on public.profiles;
create trigger trg_protect_avatar_skin
before update on public.profiles
for each row execute function public.protect_avatar_skin();

create or replace function public.set_user_skin(p_target_user_id uuid, p_skin text)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
  updated_row public.profiles;
begin
  select role into caller_role
  from public.profiles
  where id = auth.uid();

  if caller_role is distinct from 'owner' then
    raise exception 'Only workspace owners can assign skins';
  end if;

  if p_skin not in ('none', 'captain_america', 'spider_man', 'hulk', 'batman', 'darth_vader', 'luke_skywalker', 'yoda', 'stormtrooper', 'spongebob', 'patrick_star', 'pikachu', 'dr_doom') then
    raise exception 'Invalid skin: %', p_skin;
  end if;

  update public.profiles
  set
    avatar = jsonb_set(coalesce(avatar, '{}'::jsonb), '{skin}', to_jsonb(p_skin), true),
    updated_at = now()
  where id = p_target_user_id
  returning * into updated_row;

  if updated_row.id is null then
    raise exception 'Target user not found';
  end if;

  return updated_row;
end;
$$;

grant execute on function public.set_user_skin(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Krusty Kash Roulette Wagers Ledger & Atomic Spin RPC
-- ---------------------------------------------------------------------------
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
