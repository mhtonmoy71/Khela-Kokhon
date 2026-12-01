-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট: "আপনিই কি এই খেলোয়াড়?"
--  কাউকে অ্যাপে না থাকা অবস্থায় নাম লিখে দলে যোগ করা হয়েছিল; পরে তিনি একই নামে খেলা কখনে সাইন আপ করলে
--  অ্যাপ জিজ্ঞেস করে, হ্যাঁ বললে আগের সব রান-উইকেট তাঁর প্রোফাইলে চলে আসে।
--  আগে local_cricket.sql আর local_cricket_people.sql (lc_norm, pg_trgm) চালানো থাকতে হবে। আবার চালালেও ক্ষতি নেই।
-- ═══════════════════════════════════════════════════════════════

-- কে কোন নাম নিজের বলে নিলেন (পরে প্রশ্ন উঠলে দেখার জন্য), আর কে "না, আমি নই" বলেছেন
create table if not exists lc_claims (
  id         bigint generated always as identity primary key,
  user_id    uuid references auth.users on delete set null,
  player_id  uuid,                 -- যে সারিতে জুড়লেন (তাঁর নিজের)
  from_name  text,
  teams      text[],
  created_at timestamptz default now()
);
create table if not exists lc_claim_skips (
  user_id   uuid references auth.users on delete cascade,
  player_id uuid references lc_players on delete cascade,
  primary key (user_id, player_id)
);
alter table lc_claims enable row level security;
alter table lc_claim_skips enable row level security;
drop policy if exists lc_claims_r on lc_claims;
create policy lc_claims_r on lc_claims for select to authenticated using (user_id = auth.uid() or lc_super());

-- একটা সারির সব হিসাব আরেক সারিতে সরানো (অনুমতি যাচাই ডাকার জায়গায়)
create or replace function lc_merge_core(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update lc_balls set data = replace(data::text, p_from::text, p_to::text)::jsonb where data::text like '%' || p_from::text || '%';
  update lc_matches set xi = replace(xi::text, p_from::text, p_to::text)::jsonb where xi::text like '%' || p_from::text || '%';
  update lc_matches set card = replace(card::text, p_from::text, p_to::text)::jsonb where card is not null and card::text like '%' || p_from::text || '%';
  update lc_matches set potm = p_to where potm = p_from;
  -- অধিনায়ক আর উইকেটকিপার (settings.roles) একই মানুষে
  update lc_matches set settings = replace(settings::text, p_from::text, p_to::text)::jsonb where settings is not null and settings::text like '%' || p_from::text || '%';
  insert into lc_team_players (team_id, player_id, added_by) select team_id, p_to, auth.uid() from lc_team_players where player_id = p_from on conflict do nothing;
  delete from lc_players where id = p_from;
end $$;
revoke execute on function lc_merge_core(uuid, uuid) from public, anon, authenticated;

-- আমার নামের সাথে মেলে এমন "অ্যাপে নেই" খেলোয়াড় (দলের নাম আর কয়টা ম্যাচ খেলেছেন সহ), বড়জোর ৫টা
create or replace function lc_claim_candidates() returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select lc_norm(display_name) n from profiles where id = auth.uid() and display_name is not null),
  c as (
    select pl.id, pl.name,
      greatest(similarity(lc_norm(pl.name), me.n), case when lc_norm(pl.name) = me.n then 1 else 0 end,
               case when char_length(lc_norm(pl.name)) >= 3 then word_similarity(lc_norm(pl.name), me.n) * 0.9 else 0 end) score
    from lc_players pl, me
    where auth.uid() is not null and pl.user_id is null and me.n <> ''
      and not exists (select 1 from lc_claim_skips s where s.user_id = auth.uid() and s.player_id = pl.id)
      and (lc_norm(pl.name) = me.n or similarity(lc_norm(pl.name), me.n) >= 0.55
        or (char_length(lc_norm(pl.name)) >= 3 and word_similarity(lc_norm(pl.name), me.n) >= 0.85))
    order by score desc
    limit 5
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
    'teams', (select coalesce(jsonb_agg(t.name), '[]') from lc_team_players tp join lc_teams t on t.id = tp.team_id where tp.player_id = c.id),
    'matches', (select count(*) from lc_matches m where (m.xi -> 'a') ? c.id::text or (m.xi -> 'b') ? c.id::text)) order by c.score desc), '[]')
  from c
$$;

-- "হ্যাঁ, আমিই": নামটা আসলেই আমার নামের সাথে মেলে কি না আবার দেখে, তারপর সব হিসাব আমার সারিতে
create or replace function lc_claim(p_player uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f lc_players; me lc_players; ok boolean; tnames text[];
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  select * into f from lc_players where id = p_player;
  if f.id is null or f.user_id is not null then return jsonb_build_object('ok', false, 'error', 'player'); end if;
  select exists (select 1 from jsonb_array_elements(lc_claim_candidates()) x where x->>'id' = p_player::text) into ok;
  if not ok then return jsonb_build_object('ok', false, 'error', 'name'); end if;
  me := lc_me_player(null);
  select array_agg(t.name) into tnames from lc_team_players tp join lc_teams t on t.id = tp.team_id where tp.player_id = p_player;
  perform lc_merge_core(p_player, me.id);
  insert into lc_claims (user_id, player_id, from_name, teams) values (auth.uid(), me.id, f.name, tnames);
  return jsonb_build_object('ok', true, 'player', me.id);
end $$;

-- "না, আমি নই": আর জিজ্ঞেস করা হবে না
create or replace function lc_claim_skip(p_player uuid) returns void
language sql security definer set search_path = public as $$
  insert into lc_claim_skips (user_id, player_id) select auth.uid(), p_player where auth.uid() is not null on conflict do nothing
$$;

-- দলের অ্যাডমিনের জোড়া দেওয়াও এখন একই মূল ফাংশনে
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
  perform lc_merge_core(p_from, p_to);
  return jsonb_build_object('ok', true);
end $$;

grant execute on function lc_claim_candidates(), lc_claim(uuid), lc_claim_skip(uuid) to authenticated;
