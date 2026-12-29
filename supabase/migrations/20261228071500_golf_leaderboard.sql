-- Sunny Links 3D Mini-Golf persistent leaderboard
begin;

create table if not exists public.golf_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  player_name text not null check (char_length(trim(player_name)) between 1 and 40),
  total_strokes integer not null check (total_strokes between 3 and 150),
  par_total integer not null default 25 check (par_total between 6 and 60),
  holes_played integer not null default 9 check (holes_played in (3, 9)),
  hole_in_ones integer not null default 0 check (hole_in_ones between 0 and 9),
  chaos_mode boolean not null default true,
  multiplayer boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_golf_scores_board
  on public.golf_scores(holes_played, total_strokes asc, hole_in_ones desc, created_at asc);

alter table public.golf_scores enable row level security;

drop policy if exists "golf_scores_select" on public.golf_scores;
create policy "golf_scores_select"
  on public.golf_scores for select
  to authenticated
  using (true);

drop policy if exists "golf_scores_insert_own" on public.golf_scores;
create policy "golf_scores_insert_own"
  on public.golf_scores for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

grant select, insert on public.golf_scores to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.golf_scores;
exception when duplicate_object then null;
end $$;

commit;
