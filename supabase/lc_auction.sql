-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট: খেলোয়াড় নিলাম
--  টুর্নামেন্টের অ্যাডমিন নিলাম চালান (খেলোয়াড় তোলেন, বিক্রি/অবিক্রীত ঘোষণা করেন)।
--  ডাক দিতে পারেন টুর্নামেন্টের অ্যাডমিন (যেকোনো দলের হয়ে) বা দলের অ্যাডমিন (নিজের দলের হয়ে, নিজের ফোন থেকে)।
--  বিক্রি হলে খেলোয়াড় সাথে সাথে সেই দলের স্কোয়াডে।
--  সব লেখা নিচের ফাংশন দিয়ে, যাতে বাজেট আর পালা ঠিক থাকে। পড়া সবার জন্য খোলা (দর্শকও দেখবেন)।
-- ═══════════════════════════════════════════════════════════════

create table if not exists lc_auctions (
  id            uuid primary key default gen_random_uuid(),
  tournament_id uuid not null unique references lc_tournaments on delete cascade,
  budget        int  not null default 10000 check (budget > 0),
  base          int  not null default 500 check (base >= 0),
  step          int  not null default 100 check (step > 0),
  max_players   int  not null default 0 check (max_players >= 0),      -- ০ মানে সীমা নেই
  status        text not null default 'setup' check (status in ('setup', 'live', 'done')),
  cur_player    uuid references lc_players on delete set null,
  cur_bid       int,
  cur_team      uuid references lc_teams on delete set null,
  cur_at        timestamptz,
  rev           int  not null default 0,                                -- প্রতিটা বদলে বাড়ে, ফোন বুঝতে পারে নতুন কিছু হয়েছে
  created_by    uuid default auth.uid(),
  created_at    timestamptz default now()
);

create table if not exists lc_auction_players (
  auction_id uuid not null references lc_auctions on delete cascade,
  player_id  uuid not null references lc_players on delete cascade,
  base       int,                                                       -- খালি থাকলে নিলামের ভিত্তিমূল্য
  role       text,
  status     text not null default 'pool' check (status in ('pool', 'sold', 'unsold')),
  team_id    uuid references lc_teams on delete set null,
  price      int,
  sold_at    timestamptz,
  ord        int  not null default 0,
  primary key (auction_id, player_id)
);
create index if not exists lc_auction_players_team on lc_auction_players (auction_id, team_id);

-- ডাকের ইতিহাস (শেষের কয়েকটা দেখানোর জন্য)
create table if not exists lc_auction_bids (
  id         bigserial primary key,
  auction_id uuid not null references lc_auctions on delete cascade,
  player_id  uuid not null,
  team_id    uuid not null,
  bid        int  not null,
  by_user    uuid default auth.uid(),
  created_at timestamptz default now()
);
create index if not exists lc_auction_bids_a on lc_auction_bids (auction_id, id desc);

alter table lc_auctions enable row level security;
alter table lc_auction_players enable row level security;
alter table lc_auction_bids enable row level security;
drop policy if exists lc_auc_r on lc_auctions;
create policy lc_auc_r on lc_auctions for select using (true);
drop policy if exists lc_aucp_r on lc_auction_players;
create policy lc_aucp_r on lc_auction_players for select using (true);
drop policy if exists lc_aucb_r on lc_auction_bids;
create policy lc_aucb_r on lc_auction_bids for select using (true);

-- দলের খরচ
create or replace function lc_auction_spent(p_a uuid, p_team uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(price), 0)::int from lc_auction_players where auction_id = p_a and team_id = p_team and status = 'sold'
$$;

-- নিলাম খোলা বা নিয়ম বদলানো
create or replace function lc_auction_setup(p_tour uuid, p_budget int, p_base int, p_step int, p_max int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  if not lc_can('tournament', p_tour) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_budget <= 0 or p_base < 0 or p_step <= 0 or p_max < 0 then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  insert into lc_auctions (tournament_id, budget, base, step, max_players) values (p_tour, p_budget, p_base, p_step, p_max)
    on conflict (tournament_id) do update set budget = excluded.budget, base = excluded.base, step = excluded.step, max_players = excluded.max_players, rev = lc_auctions.rev + 1
    returning * into a;
  return jsonb_build_object('ok', true, 'id', a.id);
end $$;

-- খেলোয়াড় তালিকায় তোলা / সরানো
create or replace function lc_auction_add(p_a uuid, p_players uuid[], p_base int default null, p_role text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; n int;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  insert into lc_auction_players (auction_id, player_id, base, role, ord)
    select p_a, x, p_base, nullif(trim(p_role), ''), (select coalesce(max(ord), 0) from lc_auction_players where auction_id = p_a) + row_number() over ()
    from unnest(p_players) x where exists (select 1 from lc_players where id = x)
    on conflict do nothing;
  get diagnostics n = row_count;
  update lc_auctions set rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true, 'added', n);
end $$;

create or replace function lc_auction_remove(p_a uuid, p_player uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.cur_player = p_player then return jsonb_build_object('ok', false, 'error', 'current'); end if;
  delete from lc_auction_players where auction_id = p_a and player_id = p_player and status <> 'sold';
  update lc_auctions set rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true);
end $$;

-- পরের খেলোয়াড় তোলা (p_player খালি হলে তালিকা থেকে এলোমেলো একজন; অবিক্রীতরা শেষে আবার আসতে পারেন)
create or replace function lc_auction_next(p_a uuid, p_player uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; pl lc_auction_players;
begin
  select * into a from lc_auctions where id = p_a for update;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.cur_player is not null then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  if p_player is null then
    select * into pl from lc_auction_players where auction_id = p_a and status = 'pool' order by random() limit 1;
    if not found then
      select * into pl from lc_auction_players where auction_id = p_a and status = 'unsold' order by random() limit 1;
    end if;
  else
    select * into pl from lc_auction_players where auction_id = p_a and player_id = p_player and status <> 'sold';
  end if;
  if pl.player_id is null then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  update lc_auctions set status = 'live', cur_player = pl.player_id, cur_bid = coalesce(pl.base, a.base), cur_team = null, cur_at = now(), rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true, 'player', pl.player_id);
end $$;

-- ডাক: প্রথম ডাক ভিত্তিমূল্যে, এরপর প্রতিবার এক ধাপ বেশি। p_bid দিলে (অ্যাডমিন) সরাসরি সেই দাম, তবে বর্তমানের চেয়ে বেশি হতে হবে
create or replace function lc_auction_bid(p_a uuid, p_team uuid, p_rev int default null, p_bid int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; nb int; left_ int; cnt int; boss boolean;
begin
  select * into a from lc_auctions where id = p_a for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'missing'); end if;
  boss := lc_can('tournament', a.tournament_id);
  if not boss and not lc_can('team', p_team) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not exists (select 1 from lc_tournament_teams where tournament_id = a.tournament_id and team_id = p_team) then return jsonb_build_object('ok', false, 'error', 'team'); end if;
  if a.cur_player is null then return jsonb_build_object('ok', false, 'error', 'idle'); end if;
  if p_rev is not null and p_rev <> a.rev then return jsonb_build_object('ok', false, 'error', 'stale', 'rev', a.rev); end if;
  if a.cur_team = p_team then return jsonb_build_object('ok', false, 'error', 'leading'); end if;
  nb := case when a.cur_team is null then a.cur_bid else a.cur_bid + a.step end;
  if boss and p_bid is not null then
    if p_bid < nb then return jsonb_build_object('ok', false, 'error', 'low'); end if;
    nb := p_bid;
  end if;
  left_ := a.budget - lc_auction_spent(p_a, p_team);
  if nb > left_ then return jsonb_build_object('ok', false, 'error', 'budget', 'left', left_); end if;
  if a.max_players > 0 then
    select count(*) into cnt from lc_auction_players where auction_id = p_a and team_id = p_team and status = 'sold';
    if cnt >= a.max_players then return jsonb_build_object('ok', false, 'error', 'full'); end if;
  end if;
  update lc_auctions set cur_bid = nb, cur_team = p_team, cur_at = now(), rev = rev + 1 where id = p_a;
  insert into lc_auction_bids (auction_id, player_id, team_id, bid) values (p_a, a.cur_player, p_team, nb);
  return jsonb_build_object('ok', true, 'bid', nb);
end $$;

-- হাতুড়ি: ডাক থাকলে বিক্রি (স্কোয়াডে যোগ), না থাকলে অবিক্রীত
create or replace function lc_auction_hammer(p_a uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  select * into a from lc_auctions where id = p_a for update;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.cur_player is null then return jsonb_build_object('ok', false, 'error', 'idle'); end if;
  if a.cur_team is null then
    update lc_auction_players set status = 'unsold', team_id = null, price = null where auction_id = p_a and player_id = a.cur_player;
  else
    update lc_auction_players set status = 'sold', team_id = a.cur_team, price = a.cur_bid, sold_at = now() where auction_id = p_a and player_id = a.cur_player;
    insert into lc_team_players (team_id, player_id, added_by) values (a.cur_team, a.cur_player, auth.uid()) on conflict do nothing;
  end if;
  update lc_auctions set cur_player = null, cur_bid = null, cur_team = null, cur_at = now(), rev = rev + 1,
    status = case when exists (select 1 from lc_auction_players where auction_id = p_a and status = 'pool') then 'live' else status end
    where id = p_a;
  return jsonb_build_object('ok', true, 'sold', a.cur_team is not null, 'team', a.cur_team, 'price', a.cur_bid);
end $$;

-- ভুল হলে: তোলা খেলোয়াড়কে ফিরিয়ে নেওয়া (ডাক বাতিল), বা বিক্রি বাতিল করে আবার তালিকায়
create or replace function lc_auction_undo(p_a uuid, p_player uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; pl lc_auction_players;
begin
  select * into a from lc_auctions where id = p_a for update;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_player is null then
    update lc_auctions set cur_player = null, cur_bid = null, cur_team = null, rev = rev + 1 where id = p_a;
    return jsonb_build_object('ok', true);
  end if;
  select * into pl from lc_auction_players where auction_id = p_a and player_id = p_player;
  if pl.status = 'sold' then
    delete from lc_team_players where team_id = pl.team_id and player_id = p_player;
  end if;
  update lc_auction_players set status = 'pool', team_id = null, price = null, sold_at = null where auction_id = p_a and player_id = p_player;
  update lc_auctions set rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true);
end $$;

-- নিলাম শেষ / আবার খোলা
create or replace function lc_auction_status(p_a uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_status not in ('setup', 'live', 'done') then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  update lc_auctions set status = p_status, cur_player = case when p_status = 'done' then null else cur_player end,
    cur_team = case when p_status = 'done' then null else cur_team end, rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function lc_auction_setup(uuid, int, int, int, int), lc_auction_add(uuid, uuid[], int, text), lc_auction_remove(uuid, uuid),
  lc_auction_next(uuid, uuid), lc_auction_bid(uuid, uuid, int, int), lc_auction_hammer(uuid), lc_auction_undo(uuid, uuid), lc_auction_status(uuid, text) from public, anon;
grant execute on function lc_auction_setup(uuid, int, int, int, int), lc_auction_add(uuid, uuid[], int, text), lc_auction_remove(uuid, uuid),
  lc_auction_next(uuid, uuid), lc_auction_bid(uuid, uuid, int, int), lc_auction_hammer(uuid), lc_auction_undo(uuid, uuid), lc_auction_status(uuid, text) to authenticated;
grant execute on function lc_auction_spent(uuid, uuid) to anon, authenticated;
