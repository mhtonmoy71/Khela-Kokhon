-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট: ছবি (দলের লোগো, টুর্নামেন্টের লোগো, খেলোয়াড়ের ছবি)
--  ছবি ফোনেই ছোট করে (১৬০×১৬০) সরাসরি সারিতে জমা, প্রোফাইলের ছবির মতো। আবার চালালেও ক্ষতি নেই।
--  আগে local_cricket.sql আর leaderboard_avatars.sql (user_avatar) চালানো থাকতে হবে।
-- ═══════════════════════════════════════════════════════════════

alter table lc_teams       add column if not exists logo text;
alter table lc_tournaments add column if not exists logo text;
alter table lc_players     add column if not exists photo text;

alter table lc_teams       drop constraint if exists lc_teams_logo_ok;
alter table lc_teams       add constraint lc_teams_logo_ok check (logo is null or (length(logo) < 120000 and logo like 'data:image/%'));
alter table lc_tournaments drop constraint if exists lc_tournaments_logo_ok;
alter table lc_tournaments add constraint lc_tournaments_logo_ok check (logo is null or (length(logo) < 120000 and logo like 'data:image/%'));
alter table lc_players     drop constraint if exists lc_players_photo_ok;
alter table lc_players     add constraint lc_players_photo_ok check (photo is null or (length(photo) < 120000 and photo like 'data:image/%'));

-- খেলোয়াড়দের ছবি একসাথে: নিজের দেওয়া ছবি, না থাকলে খেলা কখনের প্রোফাইলের ছবি
create or replace function lc_photos(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(x.id, x.ph), '{}') from (
    select p.id, coalesce(p.photo, case when p.user_id is not null then user_avatar(p.user_id) end) ph
    from lc_players p where p.id = any(p_ids)
  ) x where x.ph is not null
$$;

-- খেলোয়াড়ের ছবি বদলানো: নিজে, যিনি নামটা যোগ করেছেন, সেই খেলোয়াড়ের দলের অ্যাডমিন, বা প্রতিষ্ঠাতা
create or replace function lc_set_player_photo(p_player uuid, p_photo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p lc_players;
begin
  select * into p from lc_players where id = p_player;
  if p.id is null then return jsonb_build_object('ok', false, 'error', 'player'); end if;
  if not (lc_super() or p.user_id = auth.uid() or (p.user_id is null and (p.created_by = auth.uid()
      or exists (select 1 from lc_team_players tp where tp.player_id = p.id and lc_can('team', tp.team_id))))) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  update lc_players set photo = p_photo where id = p_player;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function lc_photos(uuid[]) to anon, authenticated;
grant execute on function lc_set_player_photo(uuid, text) to authenticated;
