-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট: টুর্নামেন্টের মৌসুম (যেমন এসপিএল মৌসুম ১, মৌসুম ২)
--  একই টুর্নামেন্টের সব মৌসুমের series একই (প্রথম মৌসুমের id)। আবার চালালেও ক্ষতি নেই।
--  আগে local_cricket.sql চালানো থাকতে হবে।
-- ═══════════════════════════════════════════════════════════════
alter table lc_tournaments add column if not exists logo text;   -- local_cricket_media.sql না চালানো থাকলেও চলে
alter table lc_tournaments add column if not exists series uuid;
alter table lc_tournaments add column if not exists season text;
create index if not exists lc_tournaments_series on lc_tournaments (series);

-- নতুন মৌসুম: নাম, জায়গা, নিয়ম, লোগো আর দলগুলো আগের মৌসুম থেকে; যিনি খোলেন তিনিই অ্যাডমিন
create or replace function lc_new_season(p_from uuid, p_season text, p_copy_teams boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f lc_tournaments; sid uuid; nid uuid; n int;
begin
  if not lc_can('tournament', p_from) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into f from lc_tournaments where id = p_from;
  sid := coalesce(f.series, f.id);
  -- প্রথম মৌসুমের নাম না থাকলে "১"
  update lc_tournaments set series = sid, season = coalesce(season, '১') where id = p_from and series is null;
  select count(*) into n from lc_tournaments where series = sid;
  insert into lc_tournaments (name, place, settings, logo, series, season, created_by)
    values (f.name, f.place, f.settings, f.logo, sid, coalesce(nullif(trim(p_season), ''), (n + 1)::text), auth.uid())
    returning id into nid;
  if p_copy_teams then
    insert into lc_tournament_teams (tournament_id, team_id, grp) select nid, team_id, grp from lc_tournament_teams where tournament_id = p_from;
  end if;
  return jsonb_build_object('ok', true, 'id', nid);
end $$;
grant execute on function lc_new_season(uuid, text, boolean) to authenticated;
