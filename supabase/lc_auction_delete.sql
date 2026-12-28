-- নিলাম মুছে ফেলা (শুধু টুর্নামেন্টের অ্যাডমিন)
-- p_squads = true হলে নিলামে বিক্রি হওয়া খেলোয়াড়দের দলের স্কোয়াড থেকেও সরায়
create or replace function lc_auction_delete(p_a uuid, p_squads boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; n int := 0;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not lc_can('tournament', a.tournament_id, 'admin') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_squads then
    delete from lc_team_players tp using lc_auction_players ap
      where ap.auction_id = p_a and ap.status = 'sold' and tp.team_id = ap.team_id and tp.player_id = ap.player_id;
    get diagnostics n = row_count;
  end if;
  delete from lc_auctions where id = p_a;   -- খেলোয়াড়, ডাক, বিডার, পেডল সব cascade-এ মুছে যায়
  return jsonb_build_object('ok', true, 'removed', n);
end $$;
revoke all on function lc_auction_delete(uuid, boolean) from public, anon;
grant execute on function lc_auction_delete(uuid, boolean) to authenticated;
