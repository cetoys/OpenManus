-- CYBER DUNK: OVERDRIVE — global leaderboard.
--
-- Login-free by design: the game is a link you hand to a friend, so writes are
-- open to the anon role. Everything that keeps that safe is a CHECK constraint,
-- because a public key means the client cannot be trusted to behave.

create table if not exists public.cyberdunk_scores (
  id            uuid primary key default gen_random_uuid(),
  player_name   text        not null,
  score         integer     not null,
  rival_score   integer     not null,
  dunks         integer     not null default 0,
  long_range    integer     not null default 0,
  tackles       integer     not null default 0,
  fumbles       integer     not null default 0,
  emps          integer     not null default 0,
  top_speed_kmh integer     not null default 0,
  won           boolean     not null,
  created_at    timestamptz not null default now(),

  -- A 90-second match cannot plausibly exceed these, so anything past them is
  -- a forged payload rather than a great run.
  constraint cyberdunk_name_len   check (char_length(btrim(player_name)) between 1 and 18),
  constraint cyberdunk_score_rng  check (score       between 0 and 400),
  constraint cyberdunk_rival_rng  check (rival_score between 0 and 400),
  constraint cyberdunk_dunks_rng  check (dunks       between 0 and 66),
  constraint cyberdunk_long_rng   check (long_range  between 0 and 133),
  constraint cyberdunk_tackle_rng check (tackles     between 0 and 90),
  constraint cyberdunk_fumble_rng check (fumbles     between 0 and 90),
  constraint cyberdunk_emp_rng    check (emps        between 0 and 90),
  constraint cyberdunk_speed_rng  check (top_speed_kmh between 0 and 200),
  -- Points only come in 3s and 6s, so any total is reachable as 3a + 6b.
  constraint cyberdunk_score_shape check (score % 3 = 0 and rival_score % 3 = 0),
  -- The scoreboard has to agree with the breakdown it claims.
  constraint cyberdunk_score_matches check (score >= dunks * 6 + long_range * 3),
  constraint cyberdunk_won_matches   check (won = (score > rival_score))
);

comment on table public.cyberdunk_scores is
  'Cyber Dunk: Overdrive shared leaderboard. Login-free; anon writes allowed, bounded by CHECK constraints.';

-- Top-N by score is the only read pattern the game has.
create index if not exists cyberdunk_scores_rank_idx
  on public.cyberdunk_scores (score desc, created_at asc);

alter table public.cyberdunk_scores enable row level security;

drop policy if exists cyberdunk_scores_read on public.cyberdunk_scores;
create policy cyberdunk_scores_read
  on public.cyberdunk_scores for select
  to anon, authenticated
  using (true);

drop policy if exists cyberdunk_scores_insert on public.cyberdunk_scores;
create policy cyberdunk_scores_insert
  on public.cyberdunk_scores for insert
  to anon, authenticated
  with check (true);

-- No update or delete policy: rows are append-only for everyone but the owner.
