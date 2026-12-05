-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট: একই মানুষের দুটো খেলোয়াড়-সারি খুঁজে বের করা আর জোড়া দেওয়া (ক্যারিয়ার সিঙ্ক)
--  · নাম মেলানো: ইংরেজি বানানের ফারাক (Nafis/Nafiz, Shakib/Sakib, Md. বাদ) আর বাংলার কার-চিহ্নের ফারাক মাফ
--  · একই নাম মানেই একই মানুষ নয়: একই ম্যাচে দুজন খেললে কখনো এক নন; একই দলের হয়ে খেলা বা একই সতীর্থ থাকলে সম্ভাবনা বেশি
--  · নতুন খেলোয়াড় যোগের সময় মিলে যাওয়া আগের খেলোয়াড় দেখানো (lc_player_suggest)
--  · অ্যাডমিনের জন্য সম্ভাব্য জোড়ার তালিকা (lc_dupe_pairs); জোড়া দেওয়া আগের lc_merge_player দিয়েই
--  আগে local_cricket.sql, local_cricket_people.sql, local_cricket_claim.sql, local_cricket_names_bn.sql চালানো থাকতে হবে।
--  Supabase → SQL Editor-এ একবার চালান; আবার চালালেও ক্ষতি নেই।
-- ═══════════════════════════════════════════════════════════════

-- নামের "চাবি": ইংরেজিতে উচ্চারণ কাছাকাছি হলে একই চাবি; বাংলা হলে lc_norm
create or replace function lc_key(t text) returns text language plpgsql immutable as $$
declare s text := lower(coalesce(t, ''));
begin
  if s ~ '[ঀ-৿]' then return replace(lc_norm(t), ' ', ''); end if;
  s := regexp_replace(s, '[.\-_'']', ' ', 'g');
  s := regexp_replace(trim(s), '^(md|mohammad|muhammad|mohammed|mohamed|mohd|mst|sk|sheikh|shaikh)\s+', '');
  s := replace(replace(replace(replace(replace(replace(replace(replace(s, 'ph', 'f'), 'th', 't'), 'sh', 's'), 'kh', 'k'), 'gh', 'g'), 'bh', 'b'), 'dh', 'd'), 'ck', 'k');
  s := translate(s, 'zqvcwyj', 'skbkoiz');
  s := regexp_replace(s, '\s+', '', 'g');
  if s = '' then return ''; end if;
  s := regexp_replace(s, '(.)\1+', '\1', 'g');
  return left(s, 1) || regexp_replace(substr(s, 2), '[aeiou]', '', 'g');
end $$;

-- দুই নামের মিল (০–১): চাবি এক হলে ০.৯৫; নইলে ট্রাইগ্রাম মিল (ইংরেজি আর বাংলা দুই রূপেই)
create or replace function lc_name_sim(a text, abn text, b text, bbn text) returns numeric language sql immutable as $$
  select greatest(
    case when lc_key(a) <> '' and lc_key(a) = lc_key(b) then 0.95 else 0 end,
    case when coalesce(abn, '') <> '' and coalesce(bbn, '') <> '' and lc_key(abn) = lc_key(bbn) then 0.95 else 0 end,
    case when coalesce(abn, '') <> '' and lc_key(abn) = lc_key(b) then 0.9 else 0 end,
    case when coalesce(bbn, '') <> '' and lc_key(a) = lc_key(bbn) then 0.9 else 0 end,
    similarity(lc_norm(a), lc_norm(b)),
    case when coalesce(abn, '') <> '' and coalesce(bbn, '') <> '' then similarity(lc_norm(abn), lc_norm(bbn)) else 0 end,
    case when char_length(lc_key(a)) >= 3 and char_length(lc_key(b)) >= 3 and (lc_key(a) like lc_key(b) || '%' or lc_key(b) like lc_key(a) || '%') then 0.7 else 0 end
  )::numeric
$$;

-- নামের কোনো একটা শব্দ মিলে গেলে (যেমন "তন্ময়" লিখলে "মাহবুব হাসান তন্ময়")
create or replace function lc_word_hit(name text, q text) returns boolean language sql immutable as $$
  select exists (
    select 1 from regexp_split_to_table(coalesce(q, ''), '\s+') a, regexp_split_to_table(coalesce(name, ''), '\s+') b
    where char_length(lc_key(a)) >= 3 and lc_key(a) = lc_key(b))
$$;

-- কে কোন ম্যাচে কোন দলের হয়ে খেলেছেন (একাদশ থেকে)
create or replace view lc_played as
  select m.id mid, s.side, case when s.side = 'a' then m.team_a else m.team_b end team_id, x.pid::uuid pid, coalesce(m.scheduled_at, m.created_at) at
  from lc_matches m
  cross join lateral (values ('a'), ('b')) s(side)
  cross join lateral jsonb_array_elements_text(coalesce(m.xi -> s.side, '[]'::jsonb)) x(pid)
  where x.pid ~ '^[0-9a-f-]{36}$';

-- একজন খেলোয়াড়ের ছোট পরিচয়: দল, ম্যাচ, শেষ খেলা
create or replace function lc_player_brief(p uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', pl.id, 'name', pl.name, 'name_bn', pl.name_bn, 'user_id', pl.user_id,
    'teams', (select coalesce(jsonb_agg(distinct t.name), '[]') from lc_teams t where t.id in (select team_id from lc_team_players where player_id = pl.id union select team_id from lc_played where pid = pl.id)),
    'matches', (select count(distinct mid) from lc_played where pid = pl.id),
    'last', (select max(at) from lc_played where pid = pl.id))
  from lc_players pl where pl.id = p
$$;

-- নতুন খেলোয়াড় যোগের সময়: এই নামে আগে থেকে যাঁরা আছেন (দলের নিজের খেলোয়াড় আগে), বড়জোর ৬ জন
create or replace function lc_player_suggest(p_q text, p_team uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (
    select pl.id, greatest(lc_name_sim(pl.name, pl.name_bn, p_q, null),
      case when lc_word_hit(pl.name, p_q) or lc_word_hit(pl.name_bn, p_q) then 0.75 else 0 end) s,
      (p_team is not null and (exists (select 1 from lc_team_players tp where tp.player_id = pl.id and tp.team_id = p_team)
        or exists (select 1 from lc_played x where x.pid = pl.id and x.team_id = p_team))) mine
    from lc_players pl
    where auth.uid() is not null and char_length(trim(coalesce(p_q, ''))) >= 2
  )
  select coalesce(jsonb_agg(lc_player_brief(c.id) || jsonb_build_object('score', round(c.s, 2), 'mine', c.mine) order by c.mine desc, c.s desc), '[]')
  from (select * from c where c.s >= 0.55 order by c.mine desc, c.s desc limit 6) c
$$;

-- দুজন কি একসাথে কোনো ম্যাচে ছিলেন? থাকলে কখনোই একই মানুষ নন
create or replace function lc_together(a uuid, b uuid) returns boolean language sql stable as $$
  select exists (select 1 from lc_played x join lc_played y on y.mid = x.mid where x.pid = a and y.pid = b)
$$;

-- "এরা আলাদা মানুষ" বলে দিলে সেই জোড়া আর দেখানো হয় না
create table if not exists lc_dupe_skips (a uuid not null, b uuid not null, by_user uuid default auth.uid(), at timestamptz default now(), primary key (a, b));
alter table lc_dupe_skips enable row level security;
create or replace function lc_dupe_skip(p_a uuid, p_b uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  if not (lc_super() or exists (select 1 from lc_team_players tp where tp.player_id in (p_a, p_b) and lc_can('team', tp.team_id))) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  insert into lc_dupe_skips (a, b) values (least(p_a, p_b), greatest(p_a, p_b)) on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- সম্ভাব্য একই মানুষের জোড়া: নাম মেলে, কখনো একসাথে খেলেননি, আর প্রমাণ আছে (একই দল, বা অন্তত ২ জন একই সতীর্থ)
-- p_player দিলে শুধু তাঁর জোড়া; p_team দিলে সেই দলের খেলোয়াড়দের জোড়া; কিছু না দিলে সব
create or replace function lc_dupe_pairs(p_player uuid default null, p_team uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with played as materialized (select mid, side, team_id, pid from lc_played),
  pteam as materialized (select distinct pid, team_id from (select player_id pid, team_id from lc_team_players union all select pid, team_id from played) z where team_id is not null),
  mates as materialized (select distinct x.pid, y.pid mate from played x join played y on y.mid = x.mid and y.side = x.side and y.pid <> x.pid),
  scope as materialized (
    select id from lc_players
    where (p_player is null or id = p_player)
      and (p_team is null or id in (select pid from pteam where team_id = p_team))
  ),
  pl as materialized (select id, name, name_bn, user_id, lc_key(name) k, nullif(lc_key(name_bn), '') kb, lc_norm(name) nn, nullif(lc_norm(name_bn), '') nb from lc_players),
  pr as materialized (
    select a.id a, b.id b,
      greatest(case when a.k <> '' and a.k = b.k then 0.95 else 0 end, case when a.kb = b.kb then 0.95 else 0 end,
               case when a.kb = b.k or a.k = b.kb then 0.9 else 0 end, similarity(a.nn, b.nn), coalesce(similarity(a.nb, b.nb), 0),
               case when char_length(a.k) >= 3 and char_length(b.k) >= 3 and (a.k like b.k || '%' or b.k like a.k || '%') then 0.7 else 0 end)::numeric s
    from pl a join pl b on a.id < b.id or ((p_player is not null or p_team is not null) and a.id > b.id)
    where (a.user_id is null or b.user_id is null)
      and (p_player is null and p_team is null or a.id in (select id from scope))
      and (a.k = b.k or a.kb = b.kb or a.kb = b.k or a.k = b.kb or a.nn % b.nn)
  ),
  ev as materialized (
    select pr.*,
      (select count(*) from pteam x join pteam y on y.team_id = x.team_id where x.pid = pr.a and y.pid = pr.b) teams,
      (select count(distinct ma.mate) from mates ma join mates mb on mb.mate = ma.mate where ma.pid = pr.a and mb.pid = pr.b and ma.mate not in (pr.a, pr.b)) mates
    from pr
    where pr.s >= 0.6 and not exists (select 1 from played x join played y on y.mid = x.mid where x.pid = pr.a and y.pid = pr.b)
      and not exists (select 1 from lc_dupe_skips k where k.a = least(pr.a, pr.b) and k.b = greatest(pr.a, pr.b))
  ),
  best as (
    select distinct on (least(a, b), greatest(a, b)) * from ev where ev.teams > 0 or ev.mates >= 2
    order by least(a, b), greatest(a, b), s desc
  )
  select coalesce(jsonb_agg(jsonb_build_object('a', lc_player_brief(t.a), 'b', lc_player_brief(t.b), 'score', round(t.s, 2), 'teams', t.teams, 'mates', t.mates,
      'can_a', (select user_id is null from lc_players where id = t.a) and (lc_super() or exists (select 1 from lc_team_players tp where tp.player_id = t.a and lc_can('team', tp.team_id))),
      'can_b', (select user_id is null from lc_players where id = t.b) and (lc_super() or exists (select 1 from lc_team_players tp where tp.player_id = t.b and lc_can('team', tp.team_id))))
    order by t.teams desc, t.mates desc, t.s desc), '[]')
  from (select * from best order by teams desc, mates desc, s desc limit 80) t
  where auth.uid() is not null
$$;

grant execute on function lc_player_suggest(text, uuid), lc_dupe_pairs(uuid, uuid), lc_player_brief(uuid), lc_dupe_skip(uuid, uuid) to authenticated;
