-- ═══════════════════════════════════════════════════════════════
--  খেলা কখন? — লোকাল ক্রিকেট (পাড়া-মহল্লার ম্যাচ আর টুর্নামেন্টের স্কোরিং)
--  Supabase → SQL Editor-এ একবার চালাতে হবে। আগের কোনো টেবিল বদলায় না; আবার চালালেও ক্ষতি নেই।
--
--  নকশা (docs/local-tournaments-plan.md):
--  · যে কেউ সাধারণ সাইন আপ করেই ম্যাচ/টুর্নামেন্ট/দল খুলতে পারেন; যিনি খোলেন তিনিই সেটার অ্যাডমিন,
--    আর তিনি যে কাউকে (ইমেইল দিয়ে) অ্যাডমিন বা স্কোরার করতে পারেন। ক্ষমতা শুধু নিজেদের খেলায়।
--  · খেলোয়াড়: প্রোফাইলে "আমি খেলোয়াড়" → lc_players-এ নিজের সারি; দলের কোড দিয়ে দলে যোগ।
--    অ্যাপে নেই এমন কাউকে নাম লিখে যোগ করা যায় (user_id ফাঁকা); পরে তিনি যুক্ত হলে দলের অ্যাডমিন জুড়ে দেন।
--  · স্কোর: প্রতিটা বল/ঘটনা lc_balls-এ এক সারি (ক্রমিক seq)। স্কোরকার্ড, টেবিল, ক্যারিয়ার সব এখান থেকে হিসাব।
-- ═══════════════════════════════════════════════════════════════


-- সুপার অ্যাডমিন (প্রতিষ্ঠাতা): সব দেখা, লুকানো, বন্ধ
create or replace function lc_super() returns boolean language sql stable as $$
  select auth.uid() = 'b9593729-5ea4-44f4-9083-7cf4d19721ee'::uuid
$$;

-- ৬ অক্ষরের কোড (০/O, ১/I-এর মতো গুলিয়ে যাওয়া অক্ষর বাদ)
create or replace function lc_code() returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6)
$$;

create table if not exists lc_players (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid unique references auth.users on delete set null,
  name       text not null check (char_length(name) between 1 and 60),
  role       text,                                   -- ব্যাটার / বোলার / অলরাউন্ডার / উইকেটকিপার (ঐচ্ছিক)
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz default now()
);

create table if not exists lc_teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 60),
  short      text,
  place      text,
  code       text unique not null default lc_code(),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz default now(),
  hidden     boolean not null default false
);

create table if not exists lc_team_players (
  team_id    uuid references lc_teams on delete cascade,
  player_id  uuid references lc_players on delete cascade,
  added_by   uuid default auth.uid(),
  created_at timestamptz default now(),
  primary key (team_id, player_id)
);

create table if not exists lc_tournaments (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  place      text,
  code       text unique not null default lc_code(),
  starts_on  date,
  settings   jsonb not null default '{}',            -- ম্যাচের নিয়ম (ওভার, বল, ওয়াইড ইত্যাদি), পয়েন্ট
  status     text not null default 'live' check (status in ('live', 'done')),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz default now(),
  hidden     boolean not null default false,
  pro        boolean not null default false
);

create table if not exists lc_tournament_teams (
  tournament_id uuid references lc_tournaments on delete cascade,
  team_id       uuid references lc_teams on delete cascade,
  grp           text,
  primary key (tournament_id, team_id)
);

create table if not exists lc_matches (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid references lc_tournaments on delete cascade,
  team_a        uuid not null references lc_teams,
  team_b        uuid not null references lc_teams,
  stage         text,                                -- গ্রুপ / কোয়ার্টার ফাইনাল / ফাইনাল …
  venue         text,
  scheduled_at  timestamptz,
  settings      jsonb not null default '{}',         -- overs, bpo, players, wide, nb, freeHit, lastMan, ball
  toss          jsonb,                               -- {won: "a"|"b", chose: "bat"|"bowl"}
  xi            jsonb not null default '{}',         -- {a: [player id…], b: […], ca, cb, wka, wkb}
  status        text not null default 'scheduled' check (status in ('scheduled', 'live', 'done', 'abandoned')),
  summary       jsonb,                               -- তালিকার জন্য ছোট হিসাব (স্কোরার অ্যাপ লেখে)
  result        jsonb,
  potm          uuid references lc_players on delete set null,
  created_by    uuid default auth.uid() references auth.users on delete set null,
  created_at    timestamptz default now(),
  updated_at    timestamptz default now(),
  hidden        boolean not null default false
);
create index if not exists lc_matches_tour on lc_matches (tournament_id);
create index if not exists lc_matches_status on lc_matches (status, updated_at desc);

-- প্রতিটা বল বা ঘটনা (ইনিংস শেষ, রিটায়ার ইত্যাদি)
create table if not exists lc_balls (
  match_id   uuid references lc_matches on delete cascade,
  seq        int not null,
  data       jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz default now(),
  primary key (match_id, seq)
);

-- কে কোন দল/টুর্নামেন্ট/ম্যাচের অ্যাডমিন বা স্কোরার
create table if not exists lc_admins (
  scope      text not null check (scope in ('team', 'tournament', 'match')),
  scope_id   uuid not null,
  user_id    uuid not null references auth.users on delete cascade,
  role       text not null default 'admin' check (role in ('admin', 'scorer')),
  added_by   uuid default auth.uid(),
  created_at timestamptz default now(),
  primary key (scope, scope_id, user_id)
);
create index if not exists lc_admins_user on lc_admins (user_id);

-- ── ক্ষমতা যাচাই ──
-- p_min = 'admin' (সব বদলানো) বা 'scorer' (শুধু স্কোর)। ম্যাচের ক্ষেত্রে সেই টুর্নামেন্টের অ্যাডমিন/স্কোরারও পারেন।
create or replace function lc_can(p_scope text, p_id uuid, p_min text default 'admin') returns boolean
language sql stable security definer set search_path = public as $$
  select lc_super() or exists (
    select 1 from lc_admins a
    where a.user_id = auth.uid()
      and (p_min = 'scorer' or a.role = 'admin')
      and ((a.scope = p_scope and a.scope_id = p_id)
        or (p_scope = 'match' and a.scope = 'tournament'
            and a.scope_id = (select m.tournament_id from lc_matches m where m.id = p_id)))
  )
$$;

-- যিনি খোলেন তিনিই অ্যাডমিন
create or replace function lc_owner_admin() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.created_by is not null then
    insert into lc_admins (scope, scope_id, user_id, role, added_by)
    values (tg_argv[0], new.id, new.created_by, 'admin', new.created_by) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists lc_teams_owner on lc_teams;
create trigger lc_teams_owner after insert on lc_teams for each row execute function lc_owner_admin('team');
drop trigger if exists lc_tournaments_owner on lc_tournaments;
create trigger lc_tournaments_owner after insert on lc_tournaments for each row execute function lc_owner_admin('tournament');
drop trigger if exists lc_matches_owner on lc_matches;
create trigger lc_matches_owner after insert on lc_matches for each row execute function lc_owner_admin('match');

-- ── নিয়ম (RLS) ──
alter table lc_players          enable row level security;
alter table lc_teams            enable row level security;
alter table lc_team_players     enable row level security;
alter table lc_tournaments      enable row level security;
alter table lc_tournament_teams enable row level security;
alter table lc_matches          enable row level security;
alter table lc_balls            enable row level security;
alter table lc_admins           enable row level security;

do $$ declare t text; begin
  -- আবার চালালে আগের নিয়ম মুছে নতুন করে
  for t in select unnest(array['lc_players','lc_teams','lc_team_players','lc_tournaments','lc_tournament_teams','lc_matches','lc_balls','lc_admins']) loop
    execute (select coalesce(string_agg(format('drop policy if exists %I on %I;', policyname, t), ''), '') from pg_policies where tablename = t);
  end loop;
end $$;

-- খেলোয়াড়: সবাই দেখে; লগইন করা যে কেউ নাম যোগ করতে পারেন; নিজের বা নিজের যোগ করা নাম বদলানো
create policy lc_players_r on lc_players for select using (true);
create policy lc_players_i on lc_players for insert to authenticated with check (created_by = auth.uid() and (user_id is null or user_id = auth.uid()));
create policy lc_players_u on lc_players for update to authenticated using (user_id = auth.uid() or created_by = auth.uid() or lc_super());

-- দল
create policy lc_teams_r on lc_teams for select using (not hidden or lc_can('team', id) or lc_super());
create policy lc_teams_i on lc_teams for insert to authenticated with check (created_by = auth.uid());
create policy lc_teams_u on lc_teams for update to authenticated using (lc_can('team', id));
create policy lc_teams_d on lc_teams for delete to authenticated using (lc_can('team', id));

create policy lc_tp_r on lc_team_players for select using (true);
create policy lc_tp_i on lc_team_players for insert to authenticated with check (lc_can('team', team_id));
create policy lc_tp_d on lc_team_players for delete to authenticated using (lc_can('team', team_id)
  or player_id in (select id from lc_players where user_id = auth.uid()));   -- নিজে দল ছাড়া

-- টুর্নামেন্ট
create policy lc_tour_r on lc_tournaments for select using (not hidden or lc_can('tournament', id) or lc_super());
create policy lc_tour_i on lc_tournaments for insert to authenticated with check (created_by = auth.uid());
create policy lc_tour_u on lc_tournaments for update to authenticated using (lc_can('tournament', id));
create policy lc_tour_d on lc_tournaments for delete to authenticated using (lc_can('tournament', id));

create policy lc_tt_r on lc_tournament_teams for select using (true);
create policy lc_tt_i on lc_tournament_teams for insert to authenticated with check (lc_can('tournament', tournament_id));
create policy lc_tt_u on lc_tournament_teams for update to authenticated using (lc_can('tournament', tournament_id));
create policy lc_tt_d on lc_tournament_teams for delete to authenticated using (lc_can('tournament', tournament_id));

-- ম্যাচ: টুর্নামেন্টের ম্যাচ খুলতে সেই টুর্নামেন্টের অ্যাডমিন হতে হয়; স্কোরার অবস্থা/স্কোর বদলাতে পারেন
create policy lc_m_r on lc_matches for select using (not hidden or lc_can('match', id, 'scorer') or lc_super());
create policy lc_m_i on lc_matches for insert to authenticated with check (created_by = auth.uid()
  and (tournament_id is null or lc_can('tournament', tournament_id)));
create policy lc_m_u on lc_matches for update to authenticated using (lc_can('match', id, 'scorer'));
create policy lc_m_d on lc_matches for delete to authenticated using (lc_can('match', id));

create policy lc_b_r on lc_balls for select using (true);
create policy lc_b_i on lc_balls for insert to authenticated with check (lc_can('match', match_id, 'scorer'));
create policy lc_b_u on lc_balls for update to authenticated using (lc_can('match', match_id, 'scorer'));
create policy lc_b_d on lc_balls for delete to authenticated using (lc_can('match', match_id, 'scorer'));

-- অ্যাডমিনের তালিকা: নিজের বা যেখানে নিজে অ্যাডমিন সেখানকার (যোগ/বাদ শুধু নিচের ফাংশনে)
create policy lc_a_r on lc_admins for select to authenticated using (user_id = auth.uid() or lc_can(scope, scope_id));

-- ── ফাংশন ──

-- "আমি খেলোয়াড়": নিজের খেলোয়াড়-সারি (না থাকলে খোলা), ফেরত সেই সারি
create or replace function lc_me_player(p_name text default null) returns lc_players
language plpgsql security definer set search_path = public as $$
declare me lc_players; nm text;
begin
  if auth.uid() is null then raise exception 'login'; end if;
  select * into me from lc_players where user_id = auth.uid();
  if found then
    if p_name is not null and char_length(trim(p_name)) between 1 and 60 then
      update lc_players set name = trim(p_name) where id = me.id returning * into me;
    end if;
    return me;
  end if;
  nm := coalesce(nullif(trim(p_name), ''),
    (select display_name from profiles where id = auth.uid()), 'খেলোয়াড়');
  insert into lc_players (user_id, name, created_by) values (auth.uid(), left(nm, 60), auth.uid()) returning * into me;
  return me;
end $$;

-- দলের কোড দিয়ে নিজে দলে যোগ
create or replace function lc_join_team(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t lc_teams; me lc_players;
begin
  if auth.uid() is null then raise exception 'login'; end if;
  select * into t from lc_teams where code = upper(trim(p_code));
  if not found then return jsonb_build_object('ok', false, 'error', 'code'); end if;
  me := lc_me_player(null);
  insert into lc_team_players (team_id, player_id, added_by) values (t.id, me.id, auth.uid()) on conflict do nothing;
  return jsonb_build_object('ok', true, 'team', to_jsonb(t) - 'created_by', 'player', me.id);
end $$;

-- ইমেইল দিয়ে কাউকে অ্যাডমিন বা স্কোরার করা (শুধু সেই দল/টুর্নামেন্ট/ম্যাচের অ্যাডমিন পারেন)
create or replace function lc_add_admin(p_scope text, p_id uuid, p_email text, p_role text default 'admin') returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid; nm text;
begin
  if not lc_can(p_scope, p_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_role not in ('admin', 'scorer') then return jsonb_build_object('ok', false, 'error', 'role'); end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then return jsonb_build_object('ok', false, 'error', 'nouser'); end if;
  insert into lc_admins (scope, scope_id, user_id, role, added_by) values (p_scope, p_id, uid, p_role, auth.uid())
    on conflict (scope, scope_id, user_id) do update set role = excluded.role;
  select coalesce(display_name, '') into nm from profiles where id = uid;
  return jsonb_build_object('ok', true, 'user_id', uid, 'name', nm);
end $$;

create or replace function lc_remove_admin(p_scope text, p_id uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not lc_can(p_scope, p_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  -- শেষ অ্যাডমিনকে সরানো যাবে না (নইলে কেউ আর বদলাতে পারবেন না)
  if (select count(*) from lc_admins where scope = p_scope and scope_id = p_id and role = 'admin' and user_id <> p_user) = 0
     and exists (select 1 from lc_admins where scope = p_scope and scope_id = p_id and user_id = p_user and role = 'admin') then
    return jsonb_build_object('ok', false, 'error', 'last');
  end if;
  delete from lc_admins where scope = p_scope and scope_id = p_id and user_id = p_user;
  return jsonb_build_object('ok', true);
end $$;

-- কোনো জায়গার অ্যাডমিন-স্কোরারদের নাম (অ্যাডমিনেরাই দেখেন)
create or replace function lc_admin_list(p_scope text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when lc_can(p_scope, p_id) then coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'role', a.role,
    'name', coalesce(p.display_name, ''), 'me', a.user_id = auth.uid()) order by a.created_at), '[]') else '[]' end
  from lc_admins a left join profiles p on p.id = a.user_id
  where a.scope = p_scope and a.scope_id = p_id
$$;

-- হাতে লেখা নাম (অ্যাপে নেই এমন খেলোয়াড়) পরে যুক্ত হওয়া খেলোয়াড়ের সাথে জুড়ে দেওয়া:
-- সব বল, একাদশ আর দলের সদস্যপদ নতুন সারিতে যায়, পুরোনো সারি মুছে যায়
create or replace function lc_merge_player(p_from uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f lc_players; t lc_players;
begin
  select * into f from lc_players where id = p_from;
  select * into t from lc_players where id = p_to;
  if f.id is null or t.id is null or f.id = t.id then return jsonb_build_object('ok', false, 'error', 'player'); end if;
  if f.user_id is not null then return jsonb_build_object('ok', false, 'error', 'registered'); end if;
  if not (lc_super() or exists (select 1 from lc_team_players tp where tp.player_id = p_from and lc_can('team', tp.team_id))) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  update lc_balls set data = replace(data::text, p_from::text, p_to::text)::jsonb where data::text like '%' || p_from::text || '%';
  update lc_matches set xi = replace(xi::text, p_from::text, p_to::text)::jsonb where xi::text like '%' || p_from::text || '%';
  update lc_matches set potm = p_to where potm = p_from;
  insert into lc_team_players (team_id, player_id, added_by) select team_id, p_to, auth.uid() from lc_team_players where player_id = p_from on conflict do nothing;
  delete from lc_players where id = p_from;
  return jsonb_build_object('ok', true);
end $$;

-- কোনো খেলোয়াড় যেসব ম্যাচ খেলেছেন (একাদশে নাম), নতুন আগে
create or replace function lc_player_matches(p_player uuid) returns setof lc_matches
language sql stable security definer set search_path = public as $$
  select * from lc_matches m
  where not m.hidden and ((m.xi -> 'a') ? p_player::text or (m.xi -> 'b') ? p_player::text)
  order by coalesce(m.scheduled_at, m.created_at) desc
  limit 300
$$;

-- আমি কোথায় কোথায় অ্যাডমিন/স্কোরার (আমার ম্যাচ, টুর্নামেন্ট, দল)
create or replace function lc_mine() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'teams', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from lc_teams t where exists
      (select 1 from lc_admins a where a.scope = 'team' and a.scope_id = t.id and a.user_id = auth.uid())), '[]'),
    'tournaments', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from lc_tournaments t where exists
      (select 1 from lc_admins a where a.scope = 'tournament' and a.scope_id = t.id and a.user_id = auth.uid())), '[]'),
    'matches', coalesce((select jsonb_agg(x order by x.created_at desc) from (select m.* from lc_matches m where exists
      (select 1 from lc_admins a where a.user_id = auth.uid() and ((a.scope = 'match' and a.scope_id = m.id)
        or (a.scope = 'tournament' and a.scope_id = m.tournament_id)))
      order by m.created_at desc limit 50) x), '[]'),
    'player', (select to_jsonb(p) from lc_players p where p.user_id = auth.uid()),
    'my_teams', coalesce((select jsonb_agg(to_jsonb(t)) from lc_teams t join lc_team_players tp on tp.team_id = t.id
      join lc_players p on p.id = tp.player_id where p.user_id = auth.uid()), '[]')
  )
$$;

grant execute on function lc_me_player(text), lc_join_team(text), lc_add_admin(text, uuid, text, text), lc_remove_admin(text, uuid, uuid),
  lc_admin_list(text, uuid), lc_merge_player(uuid, uuid), lc_mine() to authenticated;
grant execute on function lc_player_matches(uuid), lc_can(text, uuid, text) to anon, authenticated;
