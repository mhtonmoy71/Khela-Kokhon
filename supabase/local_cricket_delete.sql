-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট: দল মুছে ফেলা (দলের অ্যাডমিন বা প্রতিষ্ঠাতা)
--  দলের সব ম্যাচও মুছে যায়, তবে শুধু যদি সেই সব ম্যাচ মোছার ক্ষমতা তাঁর থাকে (অন্যের টুর্নামেন্টের ম্যাচ থাকলে না)।
--  আগে local_cricket.sql চালানো থাকতে হবে। আবার চালালেও ক্ষতি নেই।
-- ═══════════════════════════════════════════════════════════════
create or replace function lc_delete_team(p_team uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare blocked int; gone int;
begin
  if not lc_can('team', p_team) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select count(*) into blocked from lc_matches m where (m.team_a = p_team or m.team_b = p_team) and not lc_can('match', m.id);
  if blocked > 0 then return jsonb_build_object('ok', false, 'error', 'used', 'n', blocked); end if;
  delete from lc_matches m where m.team_a = p_team or m.team_b = p_team;
  get diagnostics gone = row_count;
  delete from lc_admins where scope = 'team' and scope_id = p_team;
  delete from lc_teams where id = p_team;
  return jsonb_build_object('ok', true, 'matches', gone);
end $$;
grant execute on function lc_delete_team(uuid) to authenticated;
