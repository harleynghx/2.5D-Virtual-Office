-- Add Doctor Doom (dr_doom) to owner-managed avatar skins
begin;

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

  if p_skin not in (
    'none',
    'captain_america',
    'spider_man',
    'hulk',
    'batman',
    'darth_vader',
    'luke_skywalker',
    'yoda',
    'stormtrooper',
    'spongebob',
    'patrick_star',
    'pikachu',
    'dr_doom'
  ) then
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

revoke all on function public.set_user_skin(uuid, text) from public, anon;
grant execute on function public.set_user_skin(uuid, text) to authenticated;

commit;
