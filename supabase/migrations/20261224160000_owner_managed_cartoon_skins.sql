-- Restore the original owner-managed skin behavior and retain both cartoon skins.
begin;

lock table public.profiles in share row exclusive mode;

drop index if exists public.profiles_unique_special_skin;
alter table public.profiles drop constraint if exists profiles_avatar_skin_valid;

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

  if p_skin not in ('none', 'captain_america', 'spider_man', 'hulk', 'batman', 'darth_vader', 'luke_skywalker', 'yoda', 'stormtrooper', 'spongebob', 'patrick_star') then
    raise exception 'Invalid skin: %', p_skin;
  end if;

  update public.profiles
  set avatar = jsonb_set(coalesce(avatar, '{}'::jsonb), '{skin}', to_jsonb(p_skin), true),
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

commit;
