-- Bawal Sikat! database: schema, security and the server-authoritative game engine.
--
-- Every game rule runs here, inside SECURITY DEFINER functions. Clients sign in
-- anonymously, can READ only their own room (through RLS and bs_state), and can
-- CHANGE anything only by calling the bs_* functions below. Each function locks
-- the room row first, so all transitions for one room happen one at a time.
--
-- State machine (rooms.phase):
--   LOBBY -> QUESTION -> ANSWERING -> REVEAL -> REVIEW -> SCOREBOARD -> NEXT_ROUND -> ... -> GAME_OVER
-- (NEXT_ROUND is passed through instantly while the next round is created.)

create extension if not exists fuzzystrmatch with schema extensions;

-- ---------------------------------------------------------------------------
-- Verified answer database (never readable by players)
-- ---------------------------------------------------------------------------
create table if not exists public.questions (
  id text primary key,
  category text not null,
  prompt text not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  active boolean not null default true
);

create table if not exists public.answers (
  id text primary key,
  name text not null
);

create table if not exists public.answer_aliases (
  answer_id text not null references public.answers (id) on delete cascade,
  alias_key text not null,
  primary key (answer_id, alias_key)
);
create index if not exists answer_aliases_key_idx on public.answer_aliases (alias_key);

create table if not exists public.question_answers (
  question_id text not null references public.questions (id) on delete cascade,
  answer_id text not null references public.answers (id) on delete cascade,
  primary key (question_id, answer_id)
);
create index if not exists question_answers_answer_idx on public.question_answers (answer_id);

create table if not exists public.dataset_meta (
  id int primary key check (id = 1),
  version text not null,
  built_at timestamptz not null
);

-- ---------------------------------------------------------------------------
-- Rooms and games
-- ---------------------------------------------------------------------------
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[0-9]{6}$'),
  phase text not null default 'LOBBY'
    check (phase in ('LOBBY', 'QUESTION', 'ANSWERING', 'REVEAL', 'REVIEW', 'SCOREBOARD', 'NEXT_ROUND', 'GAME_OVER')),
  phase_ends_at timestamptz,
  host_player_id uuid,
  settings jsonb not null,
  current_game_id uuid,
  current_round_id uuid,
  version bigint not null default 0,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null,
  nickname text not null check (char_length(nickname) between 1 and 16),
  avatar text not null check (char_length(avatar) between 1 and 24),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at timestamptz,
  kicked boolean not null default false,
  unique (room_id, user_id)
);
create unique index if not exists players_room_nickname_idx
  on public.players (room_id, lower(nickname)) where not kicked;
create index if not exists players_user_idx on public.players (user_id);

alter table public.rooms
  drop constraint if exists rooms_host_fk,
  add constraint rooms_host_fk foreign key (host_player_id) references public.players (id) on delete set null;

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  settings jsonb not null,
  question_ids text[] not null,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  round_no int not null,
  question_id text not null references public.questions (id),
  answer_starts_at timestamptz,
  deadline_at timestamptz,
  revealed_at timestamptz,
  finalized_at timestamptz,
  submitted_count int not null default 0,
  unique (game_id, round_no)
);

alter table public.rooms
  drop constraint if exists rooms_game_fk,
  add constraint rooms_game_fk foreign key (current_game_id) references public.games (id) on delete set null,
  drop constraint if exists rooms_round_fk,
  add constraint rooms_round_fk foreign key (current_round_id) references public.rounds (id) on delete set null;

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  text text not null default '' check (char_length(text) <= 80),
  normalized text not null default '',
  answer_id text references public.answers (id),
  verdict text check (verdict in ('unique', 'duplicate', 'invalid', 'blank', 'unverified')),
  effective_id text,
  points int not null default 0,
  community_approved boolean not null default false,
  submitted_at timestamptz not null default now(),
  unique (round_id, player_id)
);
create index if not exists submissions_game_idx on public.submissions (game_id);

-- Disputes outlive rooms so they can be reviewed later.
create table if not exists public.answer_disputes (
  id uuid primary key default gen_random_uuid(),
  round_id uuid references public.rounds (id) on delete set null,
  room_id uuid references public.rooms (id) on delete set null,
  question_id text not null,
  normalized text not null,
  display_text text not null,
  challenger_player_id uuid,
  eligible_count int not null,
  status text not null default 'voting' check (status in ('voting', 'approved', 'rejected')),
  admin_status text not null default 'pending' check (admin_status in ('pending', 'accepted', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index if not exists answer_disputes_round_text_idx
  on public.answer_disputes (round_id, normalized) where round_id is not null;

create table if not exists public.dispute_votes (
  dispute_id uuid not null references public.answer_disputes (id) on delete cascade,
  player_id uuid not null,
  approve boolean not null,
  voted_at timestamptz not null default now(),
  primary key (dispute_id, player_id)
);

-- ---------------------------------------------------------------------------
-- Row Level Security: deny by default, members may read their room + players.
-- ---------------------------------------------------------------------------
alter table public.questions enable row level security;
alter table public.answers enable row level security;
alter table public.answer_aliases enable row level security;
alter table public.question_answers enable row level security;
alter table public.dataset_meta enable row level security;
alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.games enable row level security;
alter table public.rounds enable row level security;
alter table public.submissions enable row level security;
alter table public.answer_disputes enable row level security;
alter table public.dispute_votes enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant select on public.rooms, public.players to authenticated;

create or replace function public.bs_is_member(p_room uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.players p
    where p.room_id = p_room and p.user_id = auth.uid() and not p.kicked
  );
$$;

drop policy if exists rooms_member_read on public.rooms;
create policy rooms_member_read on public.rooms for select to authenticated
  using (public.bs_is_member(id));
drop policy if exists players_member_read on public.players;
create policy players_member_read on public.players for select to authenticated
  using (public.bs_is_member(room_id));

-- Realtime: clients listen for rooms.version bumps, then fetch bs_state.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Pure helpers
-- ---------------------------------------------------------------------------

-- Mirrors normalizeAnswer() in src/lib/game/normalize.ts (tests/sql-parity.test.ts keeps them in sync).
create or replace function public.bs_norm(p text)
returns text
language sql immutable parallel safe set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(
      trim(
        regexp_replace(
          translate(
            replace(replace(replace(replace(
              regexp_replace(
                normalize(lower(coalesce(p, '')), NFD),
                '[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]', '', 'g'),
              'æ', 'ae'), 'œ', 'oe'), 'ß', 'ss'), 'þ', 'th'),
            'øđðłı', 'oddli'),
          '[&+]', ' and ', 'g')
      ),
      '^the\s+', ''),
    '[^a-z0-9]', '', 'g');
$$;

create or replace function public.bs_typo_allowance(n int)
returns int language sql immutable set search_path = ''
as $$ select case when n >= 10 then 2 when n >= 5 then 1 else 0 end; $$;

-- Mirrors matchAnswer() in src/lib/game/scoring.ts.
create or replace function public.bs_match_answer(p_question text, p_text text)
returns text
language plpgsql stable set search_path = ''
as $$
declare
  k text := public.bs_norm(p_text);
  allow int;
  best int;
  exact text;
  ids text[];
begin
  if k = '' then return null; end if;
  select qa.answer_id into exact
  from public.question_answers qa
  join public.answer_aliases al on al.answer_id = qa.answer_id
  where qa.question_id = p_question and al.alias_key = k
  order by qa.answer_id
  limit 1;
  if exact is not null then return exact; end if;

  allow := public.bs_typo_allowance(char_length(k));
  if allow = 0 then return null; end if;
  with d as (
    select qa.answer_id,
           extensions.levenshtein_less_equal(k, al.alias_key, allow) as dist
    from public.question_answers qa
    join public.answer_aliases al on al.answer_id = qa.answer_id
    where qa.question_id = p_question
      and char_length(al.alias_key) >= 5
      and abs(char_length(al.alias_key) - char_length(k)) <= allow
  ), m as (select min(dist) as md from d where dist <= allow)
  select (select md from m), array_agg(distinct d.answer_id)
    into best, ids
  from d, m where d.dist = m.md;
  if best is not null and array_length(ids, 1) = 1 then return ids[1]; end if;
  return null;
end;
$$;

create or replace function public.bs_clamp_settings(s jsonb)
returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  all_cats text[] := array['ph-geography','food','groceries','brands','restaurants','malls','entertainment','opm',
                           'celebrities','laro','general','world','animals','science','sports','gaming'];
  cats text[];
  diff text := coalesce(s->>'difficulty', 'mixed');
begin
  select coalesce(array_agg(c), all_cats) into cats
  from jsonb_array_elements_text(coalesce(s->'categories', '[]'::jsonb)) c
  where c = any (all_cats);
  if diff not in ('easy', 'medium', 'hard', 'mixed') then diff := 'mixed'; end if;
  return jsonb_build_object(
    'rounds', least(20, greatest(1, coalesce((s->>'rounds')::int, 8))),
    'answerSeconds', least(120, greatest(10, coalesce((s->>'answerSeconds')::int, 30))),
    'maxPlayers', least(20, greatest(2, coalesce((s->>'maxPlayers')::int, 12))),
    'difficulty', diff,
    'categories', to_jsonb(cats)
  );
exception when others then
  return jsonb_build_object('rounds', 8, 'answerSeconds', 30, 'maxPlayers', 12, 'difficulty', 'mixed',
                            'categories', to_jsonb(all_cats));
end;
$$;

-- Mirrors pickQuestions() in src/lib/game/settings.ts (filters, relaxing them if
-- the pool is too small, spreading picks across categories, avoiding repeats).
create or replace function public.bs_pick_questions(p_settings jsonb, p_players int, p_exclude text[])
returns text[]
language plpgsql volatile set search_path = ''
as $$
declare
  n int := (p_settings->>'rounds')::int;
  diff text := p_settings->>'difficulty';
  min_ans int := greatest(5, ceil(p_players * 1.5)::int);
  cats text[] := array(select jsonb_array_elements_text(p_settings->'categories'));
  pool text[];
  step int;
begin
  for step in 1..3 loop
    select array_agg(id) into pool from (
      select q.id
      from public.questions q
      join lateral (select count(*) c from public.question_answers qa where qa.question_id = q.id) ac on true
      where q.active and q.category = any (cats)
        and (step = 3 or ac.c >= min_ans)
        and (step >= 2 or diff = 'mixed' or q.difficulty = diff)
    ) x;
    exit when coalesce(array_length(pool, 1), 0) >= n;
  end loop;
  if pool is null then
    select array_agg(id) into pool from public.questions where active;
  end if;
  -- prefer questions not played yet in this room
  if (select count(*) from unnest(pool) u where u <> all (coalesce(p_exclude, '{}'))) >= n then
    pool := array(select u from unnest(pool) u where u <> all (coalesce(p_exclude, '{}')));
  end if;
  -- round-robin across categories in random order
  return array(
    select id from (
      select q.id,
             row_number() over (partition by q.category order by random()) as rn,
             cr.r as cat_rank
      from public.questions q
      join (select category, random() r from (select distinct category from public.questions) c) cr
        on cr.category = q.category
      where q.id = any (pool)
    ) t
    order by rn, cat_rank
    limit n
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal engine (not callable by clients)
-- ---------------------------------------------------------------------------
create or replace function public.bs_touch(p_room uuid)
returns void language sql volatile set search_path = ''
as $$ update public.rooms set version = version + 1, last_activity_at = now() where id = p_room; $$;

create or replace function public.bs_me(p_room uuid)
returns public.players
language plpgsql stable set search_path = ''
as $$
declare me public.players;
begin
  select * into me from public.players
  where room_id = p_room and user_id = auth.uid() and not kicked;
  if me.id is null then raise exception 'NOT_IN_ROOM' using errcode = 'P0001'; end if;
  return me;
end;
$$;

-- Players who count for "everyone answered" and vote majorities.
create or replace function public.bs_active_players(p_room uuid)
returns setof public.players
language sql stable set search_path = ''
as $$
  select * from public.players
  where room_id = p_room and not kicked and left_at is null
    and last_seen_at > now() - interval '25 seconds';
$$;

create or replace function public.bs_score_round(p_round uuid)
returns void
language plpgsql volatile set search_path = ''
as $$
begin
  -- effective id: verified canonical id, else the approved text, else null
  update public.submissions s
  set community_approved = (s.answer_id is null and s.normalized <> '' and exists (
        select 1 from public.answer_disputes d
        where d.round_id = p_round and d.normalized = s.normalized and d.status = 'approved')),
      effective_id = coalesce(s.answer_id, case when exists (
        select 1 from public.answer_disputes d
        where d.round_id = p_round and d.normalized = s.normalized and d.status = 'approved')
        then 'community:' || s.normalized end)
  where s.round_id = p_round;

  update public.submissions s
  set verdict = case
        when s.normalized = '' then 'blank'
        when r.finalized_at is not null then 'invalid'
        else 'unverified' end,
      points = 0
  from public.rounds r
  where s.round_id = p_round and r.id = p_round and s.effective_id is null;

  update public.submissions s
  set verdict = case when c.n = 1 then 'unique' else 'duplicate' end,
      points = case when c.n = 1 then 100 else 0 end
  from (
    select effective_id, count(*) as n from public.submissions
    where round_id = p_round and effective_id is not null group by effective_id
  ) c
  where s.round_id = p_round and s.effective_id = c.effective_id;
end;
$$;

create or replace function public.bs_start_round(p_room uuid, p_game uuid, p_no int)
returns void
language plpgsql volatile set search_path = ''
as $$
declare
  g public.games;
  rid uuid;
begin
  select * into g from public.games where id = p_game;
  if p_no > array_length(g.question_ids, 1) then
    update public.games set ended_at = now() where id = p_game;
    update public.rooms set phase = 'GAME_OVER', phase_ends_at = null where id = p_room;
    return;
  end if;
  insert into public.rounds (game_id, room_id, round_no, question_id)
  values (p_game, p_room, p_no, g.question_ids[p_no])
  returning id into rid;
  update public.rooms
  set phase = 'QUESTION', current_round_id = rid, phase_ends_at = now() + interval '4 seconds'
  where id = p_room;
end;
$$;

create or replace function public.bs_reveal(p_room uuid)
returns void
language plpgsql volatile set search_path = ''
as $$
declare
  rm public.rooms;
  rd public.rounds;
  g public.games;
begin
  select * into rm from public.rooms where id = p_room;
  select * into rd from public.rounds where id = rm.current_round_id;
  select * into g from public.games where id = rd.game_id;
  -- everyone still in the game gets a row; missing answers are blank
  insert into public.submissions (round_id, game_id, room_id, player_id, text, normalized)
  select rd.id, rd.game_id, p_room, p.id, '', ''
  from public.players p
  where p.room_id = p_room and not p.kicked and p.joined_at <= g.created_at
  on conflict (round_id, player_id) do nothing;
  update public.rounds set revealed_at = now() where id = rd.id;
  perform public.bs_score_round(rd.id);
  update public.rooms
  set phase = 'REVEAL', phase_ends_at = now() + make_interval(secs => 20 + 1.5 * (select count(*) from public.submissions where round_id = rd.id))
  where id = p_room;
end;
$$;

create or replace function public.bs_finalize_round(p_room uuid)
returns void
language plpgsql volatile set search_path = ''
as $$
declare rid uuid;
begin
  select current_round_id into rid from public.rooms where id = p_room;
  update public.answer_disputes set status = 'rejected', resolved_at = now()
  where round_id = rid and status = 'voting';
  update public.rounds set finalized_at = coalesce(finalized_at, now()) where id = rid;
  perform public.bs_score_round(rid);
  update public.rooms set phase = 'SCOREBOARD', phase_ends_at = now() + interval '45 seconds' where id = p_room;
end;
$$;

-- Moves the room forward one step. p_force = host asked for it.
create or replace function public.bs_step(p_room uuid, p_force boolean)
returns void
language plpgsql volatile set search_path = ''
as $$
declare
  rm public.rooms;
  rd public.rounds;
  active_n int;
  has_unverified boolean;
begin
  select * into rm from public.rooms where id = p_room;
  if rm.phase = 'QUESTION' and (p_force or now() >= rm.phase_ends_at) then
    update public.rounds
    set answer_starts_at = now(),
        deadline_at = now() + make_interval(secs => (rm.settings->>'answerSeconds')::int)
    where id = rm.current_round_id;
    update public.rooms set phase = 'ANSWERING',
      phase_ends_at = now() + make_interval(secs => (rm.settings->>'answerSeconds')::int)
    where id = p_room;
  elsif rm.phase = 'ANSWERING' then
    select * into rd from public.rounds where id = rm.current_round_id;
    select count(*) into active_n from public.bs_active_players(p_room) p
      where not exists (select 1 from public.submissions s where s.round_id = rd.id and s.player_id = p.id);
    if now() >= rd.deadline_at or active_n = 0 then
      perform public.bs_reveal(p_room);
    end if;
  elsif rm.phase = 'REVEAL' and (p_force or now() >= rm.phase_ends_at) then
    select exists (select 1 from public.submissions s where s.round_id = rm.current_round_id and s.verdict = 'unverified')
      into has_unverified;
    if has_unverified then
      update public.rooms set phase = 'REVIEW', phase_ends_at = now() + interval '60 seconds' where id = p_room;
    else
      perform public.bs_finalize_round(p_room);
    end if;
  elsif rm.phase = 'REVIEW' and (p_force or now() >= rm.phase_ends_at) then
    perform public.bs_finalize_round(p_room);
  elsif rm.phase = 'SCOREBOARD' and (p_force or now() >= rm.phase_ends_at) then
    select * into rd from public.rounds where id = rm.current_round_id;
    update public.rooms set phase = 'NEXT_ROUND' where id = p_room;
    perform public.bs_start_round(p_room, rm.current_game_id, rd.round_no + 1);
  else
    return;
  end if;
  perform public.bs_touch(p_room);
end;
$$;

-- Hand host to the longest-connected active player if the host is gone.
create or replace function public.bs_migrate_host(p_room uuid)
returns void
language plpgsql volatile set search_path = ''
as $$
declare
  rm public.rooms;
  host public.players;
  nxt uuid;
begin
  select * into rm from public.rooms where id = p_room;
  select * into host from public.players where id = rm.host_player_id;
  if host.id is not null and not host.kicked and host.left_at is null
     and host.last_seen_at > now() - interval '30 seconds' then
    return;
  end if;
  select id into nxt from public.bs_active_players(p_room) order by joined_at limit 1;
  if nxt is not null and nxt is distinct from rm.host_player_id then
    update public.rooms set host_player_id = nxt where id = p_room;
    perform public.bs_touch(p_room);
  end if;
end;
$$;

create or replace function public.bs_require_host(p_room uuid)
returns public.players
language plpgsql stable set search_path = ''
as $$
declare me public.players;
begin
  me := public.bs_me(p_room);
  if (select host_player_id from public.rooms where id = p_room) is distinct from me.id then
    raise exception 'HOST_ONLY' using errcode = 'P0001';
  end if;
  return me;
end;
$$;

create or replace function public.bs_lock_room(p_room uuid)
returns public.rooms
language plpgsql volatile set search_path = ''
as $$
declare rm public.rooms;
begin
  select * into rm from public.rooms where id = p_room for update;
  if rm.id is null then raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001'; end if;
  return rm;
end;
$$;

-- ---------------------------------------------------------------------------
-- Client API (SECURITY DEFINER, signed-in users only)
-- ---------------------------------------------------------------------------
create or replace function public.bs_now()
returns timestamptz language sql stable security definer set search_path = '' as $$ select now(); $$;

create or replace function public.bs_create_room(p_nickname text, p_avatar text, p_settings jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  rid uuid;
  pid uuid;
  c text;
  tries int := 0;
  nick text := trim(p_nickname);
begin
  if uid is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  if char_length(nick) < 1 or char_length(nick) > 16 then raise exception 'BAD_NICKNAME' using errcode = 'P0001'; end if;
  -- light abuse guard: one user cannot open many rooms at once
  if (select count(*) from public.rooms r join public.players p on p.id = r.host_player_id
      where p.user_id = uid and r.last_activity_at > now() - interval '10 minutes') >= 5 then
    raise exception 'TOO_MANY_ROOMS' using errcode = 'P0001';
  end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    begin
      insert into public.rooms (code, settings) values (c, public.bs_clamp_settings(p_settings)) returning id into rid;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 20 then raise exception 'NO_CODE' using errcode = 'P0001'; end if;
    end;
  end loop;
  insert into public.players (room_id, user_id, nickname, avatar) values (rid, uid, nick, left(p_avatar, 24))
  returning id into pid;
  update public.rooms set host_player_id = pid where id = rid;
  return jsonb_build_object('room_id', rid, 'code', c, 'player_id', pid);
end;
$$;

create or replace function public.bs_join_room(p_code text, p_nickname text, p_avatar text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  rm public.rooms;
  me public.players;
  nick text := trim(p_nickname);
  n int;
begin
  if uid is null then raise exception 'NOT_SIGNED_IN' using errcode = 'P0001'; end if;
  select * into rm from public.rooms where code = trim(p_code) for update;
  if rm.id is null then raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001'; end if;
  if rm.last_activity_at < now() - interval '2 hours' then
    delete from public.rooms where id = rm.id;
    raise exception 'ROOM_EXPIRED' using errcode = 'P0001';
  end if;
  select * into me from public.players where room_id = rm.id and user_id = uid;
  if me.id is not null then
    if me.kicked then raise exception 'KICKED' using errcode = 'P0001'; end if;
    -- rejoin keeps the same player, answers and score
    update public.players set last_seen_at = now(), left_at = null where id = me.id;
    perform public.bs_touch(rm.id);
    return jsonb_build_object('room_id', rm.id, 'code', rm.code, 'player_id', me.id, 'rejoined', true);
  end if;
  if rm.phase <> 'LOBBY' then raise exception 'GAME_IN_PROGRESS' using errcode = 'P0001'; end if;
  if char_length(nick) < 1 or char_length(nick) > 16 then raise exception 'BAD_NICKNAME' using errcode = 'P0001'; end if;
  select count(*) into n from public.players where room_id = rm.id and not kicked and left_at is null;
  if n >= (rm.settings->>'maxPlayers')::int then raise exception 'ROOM_FULL' using errcode = 'P0001'; end if;
  if exists (select 1 from public.players where room_id = rm.id and not kicked and lower(nickname) = lower(nick)) then
    raise exception 'NICKNAME_TAKEN' using errcode = 'P0001';
  end if;
  insert into public.players (room_id, user_id, nickname, avatar) values (rm.id, uid, nick, left(p_avatar, 24))
  returning * into me;
  if rm.host_player_id is null then update public.rooms set host_player_id = me.id where id = rm.id; end if;
  perform public.bs_touch(rm.id);
  return jsonb_build_object('room_id', rm.id, 'code', rm.code, 'player_id', me.id, 'rejoined', false);
end;
$$;

create or replace function public.bs_heartbeat(p_room uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare me public.players; was_away boolean;
begin
  perform public.bs_lock_room(p_room);
  me := public.bs_me(p_room);
  was_away := me.last_seen_at < now() - interval '25 seconds' or me.left_at is not null;
  update public.players set last_seen_at = now(), left_at = null where id = me.id;
  update public.rooms set last_activity_at = now() where id = p_room;
  perform public.bs_migrate_host(p_room);
  if was_away then perform public.bs_touch(p_room); end if;
end;
$$;

create or replace function public.bs_leave(p_room uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare me public.players; rm public.rooms;
begin
  me := public.bs_me(p_room);
  rm := public.bs_lock_room(p_room);
  if rm.phase = 'LOBBY' then
    delete from public.players where id = me.id;
  else
    update public.players set left_at = now() where id = me.id;
  end if;
  if rm.host_player_id = me.id or rm.host_player_id is null then
    update public.rooms set host_player_id = (
      select id from public.players where room_id = p_room and not kicked and left_at is null and id <> me.id
      order by (last_seen_at > now() - interval '25 seconds') desc, joined_at limit 1)
    where id = p_room;
  end if;
  if not exists (select 1 from public.players where room_id = p_room and not kicked and left_at is null) then
    delete from public.rooms where id = p_room;
    return;
  end if;
  perform public.bs_step(p_room, false); -- a leaver may have been the last one answering
  perform public.bs_touch(p_room);
end;
$$;

create or replace function public.bs_kick(p_room uuid, p_player uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare rm public.rooms; me public.players;
begin
  rm := public.bs_lock_room(p_room);
  me := public.bs_require_host(p_room);
  if rm.phase <> 'LOBBY' then raise exception 'LOBBY_ONLY' using errcode = 'P0001'; end if;
  if p_player = me.id then raise exception 'CANNOT_KICK_SELF' using errcode = 'P0001'; end if;
  update public.players set kicked = true where id = p_player and room_id = p_room;
  if not found then raise exception 'PLAYER_NOT_FOUND' using errcode = 'P0001'; end if;
  perform public.bs_touch(p_room);
end;
$$;

create or replace function public.bs_update_settings(p_room uuid, p_settings jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare rm public.rooms; s jsonb;
begin
  rm := public.bs_lock_room(p_room);
  perform public.bs_require_host(p_room);
  if rm.phase not in ('LOBBY', 'GAME_OVER') then raise exception 'LOBBY_ONLY' using errcode = 'P0001'; end if;
  s := public.bs_clamp_settings(p_settings);
  update public.rooms set settings = s where id = p_room;
  perform public.bs_touch(p_room);
  return s;
end;
$$;

create or replace function public.bs_start_game(p_room uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  rm public.rooms;
  n int;
  qs text[];
  gid uuid;
  used text[];
begin
  rm := public.bs_lock_room(p_room);
  perform public.bs_require_host(p_room);
  if rm.phase not in ('LOBBY', 'GAME_OVER') then raise exception 'ALREADY_STARTED' using errcode = 'P0001'; end if;
  -- players who left the lobby/previous game are dropped
  delete from public.players where room_id = p_room and (left_at is not null)
    and not exists (select 1 from public.submissions s where s.player_id = players.id);
  select count(*) into n from public.players where room_id = p_room and not kicked and left_at is null;
  if n < 2 then raise exception 'NEED_TWO_PLAYERS' using errcode = 'P0001'; end if;
  select coalesce(array_agg(q), '{}') into used from public.games g, unnest(g.question_ids) q where g.room_id = p_room;
  qs := public.bs_pick_questions(rm.settings, n, used);
  insert into public.games (room_id, settings, question_ids) values (p_room, rm.settings, qs) returning id into gid;
  update public.rooms set current_game_id = gid where id = p_room;
  perform public.bs_start_round(p_room, gid, 1);
  perform public.bs_touch(p_room);
end;
$$;

-- Host: back to the lobby with everyone still in the room (scores reset with the next game).
create or replace function public.bs_rematch(p_room uuid, p_start_now boolean default false)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare rm public.rooms;
begin
  rm := public.bs_lock_room(p_room);
  perform public.bs_require_host(p_room);
  if rm.phase <> 'GAME_OVER' then raise exception 'NOT_OVER' using errcode = 'P0001'; end if;
  if p_start_now then
    perform public.bs_start_game(p_room);
  else
    update public.rooms set phase = 'LOBBY', phase_ends_at = null, current_round_id = null where id = p_room;
    perform public.bs_touch(p_room);
  end if;
end;
$$;

create or replace function public.bs_submit_answer(p_room uuid, p_text text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  rm public.rooms;
  rd public.rounds;
  me public.players;
  txt text := left(trim(coalesce(p_text, '')), 80);
  remaining int;
begin
  rm := public.bs_lock_room(p_room);
  me := public.bs_me(p_room);
  if me.left_at is not null then raise exception 'NOT_IN_ROOM' using errcode = 'P0001'; end if;
  if rm.phase <> 'ANSWERING' then raise exception 'NOT_ANSWERING' using errcode = 'P0001'; end if;
  select * into rd from public.rounds where id = rm.current_round_id;
  -- 1.5 s grace for network lag; anything later is rejected
  if now() > rd.deadline_at + interval '1.5 seconds' then raise exception 'TOO_LATE' using errcode = 'P0001'; end if;
  begin
    insert into public.submissions (round_id, game_id, room_id, player_id, text, normalized, answer_id)
    values (rd.id, rd.game_id, p_room, me.id, txt, public.bs_norm(txt), public.bs_match_answer(rd.question_id, txt));
  exception when unique_violation then
    raise exception 'ALREADY_LOCKED' using errcode = 'P0001';
  end;
  update public.rounds set submitted_count = submitted_count + 1 where id = rd.id;
  update public.players set last_seen_at = now() where id = me.id;
  select count(*) into remaining from public.bs_active_players(p_room) p
    where not exists (select 1 from public.submissions s where s.round_id = rd.id and s.player_id = p.id);
  if remaining = 0 then perform public.bs_reveal(p_room); end if;
  perform public.bs_touch(p_room);
  return jsonb_build_object('locked', true);
end;
$$;

-- Anyone in the room may call this; it only moves on when the clock says so.
create or replace function public.bs_tick(p_room uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform public.bs_me(p_room);
  perform public.bs_lock_room(p_room);
  perform public.bs_migrate_host(p_room);
  perform public.bs_step(p_room, false);
end;
$$;

-- Host only: skip the wait (Continue / Next Round buttons).
create or replace function public.bs_advance(p_room uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare rm public.rooms;
begin
  rm := public.bs_lock_room(p_room);
  perform public.bs_require_host(p_room);
  if rm.phase not in ('QUESTION', 'REVEAL', 'REVIEW', 'SCOREBOARD') then
    raise exception 'CANNOT_ADVANCE' using errcode = 'P0001';
  end if;
  perform public.bs_step(p_room, true);
end;
$$;

create or replace function public.bs_challenge(p_room uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  rm public.rooms;
  me public.players;
  sub public.submissions;
  rd public.rounds;
  did uuid;
  owners int;
  eligible int;
begin
  rm := public.bs_lock_room(p_room);
  me := public.bs_me(p_room);
  if rm.phase <> 'REVIEW' then raise exception 'NOT_REVIEW' using errcode = 'P0001'; end if;
  select * into sub from public.submissions where round_id = rm.current_round_id and player_id = me.id;
  if sub.id is null or sub.verdict <> 'unverified' then raise exception 'NOTHING_TO_CHALLENGE' using errcode = 'P0001'; end if;
  select id into did from public.answer_disputes where round_id = rm.current_round_id and normalized = sub.normalized;
  if did is not null then return did; end if;
  select * into rd from public.rounds where id = rm.current_round_id;
  select count(*) into owners from public.submissions where round_id = rd.id and normalized = sub.normalized;
  select count(*) into eligible from public.bs_active_players(p_room) p
    where not exists (select 1 from public.submissions s where s.round_id = rd.id and s.player_id = p.id and s.normalized = sub.normalized);
  insert into public.answer_disputes (round_id, room_id, question_id, normalized, display_text, challenger_player_id, eligible_count)
  values (rd.id, p_room, rd.question_id, sub.normalized, sub.text, me.id, greatest(eligible, 0))
  returning id into did;
  if eligible <= 0 then
    update public.answer_disputes set status = 'rejected', resolved_at = now() where id = did;
  end if;
  update public.rooms set phase_ends_at = greatest(phase_ends_at, now() + interval '30 seconds') where id = p_room;
  perform public.bs_touch(p_room);
  return did;
end;
$$;

create or replace function public.bs_vote(p_room uuid, p_dispute uuid, p_approve boolean)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  rm public.rooms;
  me public.players;
  d public.answer_disputes;
  a int; r int;
  outcome text;
begin
  rm := public.bs_lock_room(p_room);
  me := public.bs_me(p_room);
  if rm.phase <> 'REVIEW' then raise exception 'NOT_REVIEW' using errcode = 'P0001'; end if;
  select * into d from public.answer_disputes where id = p_dispute and room_id = p_room and round_id = rm.current_round_id;
  if d.id is null then raise exception 'DISPUTE_NOT_FOUND' using errcode = 'P0001'; end if;
  if d.status <> 'voting' then return d.status; end if;
  if exists (select 1 from public.submissions where round_id = d.round_id and player_id = me.id and normalized = d.normalized) then
    raise exception 'CANNOT_VOTE_OWN' using errcode = 'P0001';
  end if;
  insert into public.dispute_votes (dispute_id, player_id, approve) values (d.id, me.id, p_approve)
  on conflict (dispute_id, player_id) do update set approve = excluded.approve, voted_at = now();
  select count(*) filter (where approve), count(*) filter (where not approve) into a, r
  from public.dispute_votes where dispute_id = d.id;
  -- strict majority of eligible voters; ties and full-but-split votes are rejected
  outcome := case
    when d.eligible_count <= 0 then 'rejected'
    when a * 2 > d.eligible_count then 'approved'
    when r * 2 >= d.eligible_count then 'rejected'
    when a + r >= d.eligible_count then 'rejected'
    else 'voting' end;
  if outcome <> 'voting' then
    update public.answer_disputes set status = outcome, resolved_at = now() where id = d.id;
    perform public.bs_score_round(d.round_id);
  end if;
  perform public.bs_touch(p_room);
  return outcome;
end;
$$;

-- Everything a player may see right now, and nothing more.
create or replace function public.bs_state(p_room uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  me public.players;
  rm public.rooms;
  rd public.rounds;
  q public.questions;
  g public.games;
  revealed boolean;
  result jsonb;
begin
  me := public.bs_me(p_room);
  select * into rm from public.rooms where id = p_room;
  select * into rd from public.rounds where id = rm.current_round_id;
  select * into g from public.games where id = rm.current_game_id;
  select * into q from public.questions where id = rd.question_id;
  revealed := rd.revealed_at is not null;

  result := jsonb_build_object(
    'server_now', now(),
    'room', jsonb_build_object(
      'id', rm.id, 'code', rm.code, 'phase', rm.phase, 'phase_ends_at', rm.phase_ends_at,
      'host_player_id', rm.host_player_id, 'settings', rm.settings, 'version', rm.version),
    'me', jsonb_build_object('player_id', me.id),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nickname', p.nickname, 'avatar', p.avatar,
        'connected', p.last_seen_at > now() - interval '25 seconds' and p.left_at is null,
        'left', p.left_at is not null,
        'score', coalesce((select sum(s.points) from public.submissions s where s.game_id = rm.current_game_id and s.player_id = p.id), 0),
        'submitted', exists (select 1 from public.submissions s where s.round_id = rd.id and s.player_id = p.id)
      ) order by p.joined_at)
      from public.players p where p.room_id = p_room and not p.kicked), '[]'::jsonb)
  );

  if rd.id is not null and rm.phase <> 'LOBBY' then
    result := result || jsonb_build_object('round', jsonb_build_object(
      'id', rd.id, 'no', rd.round_no, 'total', array_length(g.question_ids, 1),
      'question', jsonb_build_object('id', q.id, 'prompt', q.prompt, 'category', q.category),
      'answer_starts_at', rd.answer_starts_at, 'deadline_at', rd.deadline_at,
      'submitted_count', rd.submitted_count,
      'eligible_count', (select count(*) from public.bs_active_players(p_room))
    ));
    result := result || jsonb_build_object('my_submission', (
      select jsonb_build_object('text', s.text, 'locked', true) from public.submissions s
      where s.round_id = rd.id and s.player_id = me.id));
  end if;

  if revealed then
    result := result || jsonb_build_object(
      'results', coalesce((
        select jsonb_agg(jsonb_build_object(
          'player_id', s.player_id, 'text', s.text, 'verdict', s.verdict, 'points', s.points,
          'community_approved', s.community_approved, 'answer_key', md5(coalesce(s.effective_id, s.id::text))
        ) order by p.joined_at)
        from public.submissions s join public.players p on p.id = s.player_id
        where s.round_id = rd.id), '[]'::jsonb),
      'disputes', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', d.id, 'text', d.display_text, 'normalized', d.normalized, 'status', d.status,
          'eligible', d.eligible_count,
          'owners', (select jsonb_agg(s.player_id) from public.submissions s where s.round_id = rd.id and s.normalized = d.normalized),
          'approve', (select count(*) from public.dispute_votes v where v.dispute_id = d.id and v.approve),
          'reject', (select count(*) from public.dispute_votes v where v.dispute_id = d.id and not v.approve),
          'my_vote', (select v.approve from public.dispute_votes v where v.dispute_id = d.id and v.player_id = me.id)
        ) order by d.created_at)
        from public.answer_disputes d where d.round_id = rd.id), '[]'::jsonb),
      -- a few other valid answers, never the full list
      'other_answers', coalesce((
        select jsonb_agg(x.name) from (
          select a.name from public.question_answers qa join public.answers a on a.id = qa.answer_id
          where qa.question_id = rd.question_id
            and not exists (select 1 from public.submissions s where s.round_id = rd.id and s.answer_id = qa.answer_id)
          order by md5(a.id || rd.id::text) limit 6) x), '[]'::jsonb)
    );
  end if;

  if rm.phase = 'GAME_OVER' and g.id is not null then
    result := result || jsonb_build_object('history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'round', r2.round_no, 'player_id', s.player_id, 'verdict', s.verdict, 'points', s.points,
        'answer_key', case when s.effective_id is null then null else md5(s.effective_id) end
      ) order by r2.round_no)
      from public.submissions s join public.rounds r2 on r2.id = s.round_id
      where s.game_id = g.id), '[]'::jsonb));
  end if;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions: only the client API is callable, and only when signed in.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.bs_now(),
  public.bs_create_room(text, text, jsonb),
  public.bs_join_room(text, text, text),
  public.bs_heartbeat(uuid),
  public.bs_leave(uuid),
  public.bs_kick(uuid, uuid),
  public.bs_update_settings(uuid, jsonb),
  public.bs_start_game(uuid),
  public.bs_rematch(uuid, boolean),
  public.bs_submit_answer(uuid, text),
  public.bs_tick(uuid),
  public.bs_advance(uuid),
  public.bs_challenge(uuid),
  public.bs_vote(uuid, uuid, boolean),
  public.bs_state(uuid),
  public.bs_is_member(uuid)
to authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Expire inactive rooms (disputes are kept for review)
-- ---------------------------------------------------------------------------
create or replace function public.bs_expire_rooms()
returns int
language sql volatile security definer set search_path = ''
as $$
  with d as (delete from public.rooms where last_activity_at < now() - interval '2 hours' returning 1)
  select count(*)::int from d;
$$;
revoke execute on function public.bs_expire_rooms() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'bawal-sikat-expire-rooms';
  perform cron.schedule('bawal-sikat-expire-rooms', '*/15 * * * *', 'select public.bs_expire_rooms()');
exception when others then
  raise notice 'pg_cron not available (%); rooms still expire when someone tries to join them', sqlerrm;
end $$;
