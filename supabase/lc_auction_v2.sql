-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট নিলাম, দ্বিতীয় ধাপ (আইপিএল ধাঁচ)। lc_auction.sql চালানোর পরে চালান; আবার চালালেও ক্ষতি নেই।
--  • দলের অনুমোদিত বিডার (পেডল): হোস্ট প্রতিটা দলের জন্য কিউআর/লিংক দেন, যিনি খোলেন তিনি সেই দলের বিডার।
--    ডাক দিতে পারেন শুধু হোস্ট (টুর্নামেন্ট অ্যাডমিন) আর অনুমোদিত বিডার।
--  • হোস্টের ঘোষণা: গোয়িং ওয়ান্স / গোয়িং টোয়াইস (নতুন ডাক এলে আবার শূন্য)
--  • ডাকের ধাপ দামের সাথে বাড়ে (tiers), প্রতি ডাকের টাইমার, দলপ্রতি ন্যূনতম খেলোয়াড় (বাজেট সংরক্ষণ)
--  • খেলোয়াড়ের সেট (মার্কি, সেট ১ …)
--  • রিয়েলটাইম: পাবলিক পর্দা সাথে সাথে বদলায়
-- ═══════════════════════════════════════════════════════════════

alter table lc_auctions add column if not exists title text;
alter table lc_auctions add column if not exists timer int not null default 20;           -- সেকেন্ড; ০ মানে টাইমার নেই
alter table lc_auctions add column if not exists call int not null default 0;             -- ০ কিছু না, ১ গোয়িং ওয়ান্স, ২ গোয়িং টোয়াইস
alter table lc_auctions add column if not exists min_players int not null default 0;
alter table lc_auctions add column if not exists tiers jsonb;                             -- [{"from":2000,"step":200},{"from":5000,"step":500}]
alter table lc_auction_players add column if not exists grp text;

create table if not exists lc_auction_bidders (
  auction_id uuid not null references lc_auctions on delete cascade,
  team_id    uuid not null references lc_teams on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  name       text,
  created_at timestamptz default now(),
  primary key (auction_id, user_id)
);
create table if not exists lc_auction_paddles (
  token      text primary key,
  auction_id uuid not null references lc_auctions on delete cascade,
  team_id    uuid not null references lc_teams on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz default now()
);
alter table lc_auction_bidders enable row level security;
alter table lc_auction_paddles enable row level security;                    -- কেউ সরাসরি পড়তে পারে না
drop policy if exists lc_aucbd_r on lc_auction_bidders;
create policy lc_aucbd_r on lc_auction_bidders for select using (true);     -- পর্দায় বিডারের নাম দেখানো যায়
alter table lc_auction_bids add column if not exists by_name text;

-- রিয়েলটাইম (আগে যোগ থাকলে কিছু হয় না)
do $$ begin
  begin alter publication supabase_realtime add table lc_auctions; exception when others then null; end;
end $$;

-- এখনকার দামে ডাকের ধাপ
create or replace function lc_auction_step(a lc_auctions, p int) returns int language sql immutable as $$
  select coalesce((select (t ->> 'step')::int from jsonb_array_elements(coalesce(a.tiers, '[]'::jsonb)) t
                   where (t ->> 'from')::int <= p and (t ->> 'step')::int > 0 order by (t ->> 'from')::int desc limit 1), a.step)
$$;

-- একটা দল এখন সর্বোচ্চ কত ডাকতে পারে (ন্যূনতম খেলোয়াড় কেনার টাকা রেখে)
create or replace function lc_auction_maxbid(p_a uuid, p_team uuid) returns int
language sql stable security definer set search_path = public as $$
  select a.budget - lc_auction_spent(p_a, p_team)
    - case when a.min_players > 0 then a.base * greatest(0, a.min_players - 1 - (select count(*) from lc_auction_players where auction_id = p_a and team_id = p_team and status = 'sold'))::int else 0 end
  from lc_auctions a where a.id = p_a
$$;

drop function if exists lc_auction_setup(uuid, int, int, int, int);
create or replace function lc_auction_setup(p_tour uuid, p_budget int, p_base int, p_step int, p_max int default 0,
  p_min int default 0, p_timer int default 20, p_tiers jsonb default null, p_title text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  if not lc_can('tournament', p_tour) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_budget <= 0 or p_base < 0 or p_step <= 0 or p_max < 0 or p_min < 0 or p_timer < 0 or (p_max > 0 and p_min > p_max) then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if p_tiers is not null and jsonb_typeof(p_tiers) <> 'array' then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  insert into lc_auctions (tournament_id, budget, base, step, max_players, min_players, timer, tiers, title)
    values (p_tour, p_budget, p_base, p_step, p_max, p_min, p_timer, p_tiers, nullif(trim(p_title), ''))
    on conflict (tournament_id) do update set budget = excluded.budget, base = excluded.base, step = excluded.step, max_players = excluded.max_players,
      min_players = excluded.min_players, timer = excluded.timer, tiers = excluded.tiers, title = excluded.title, rev = lc_auctions.rev + 1
    returning * into a;
  return jsonb_build_object('ok', true, 'id', a.id);
end $$;

drop function if exists lc_auction_add(uuid, uuid[], int, text);
create or replace function lc_auction_add(p_a uuid, p_players uuid[], p_base int default null, p_role text default null, p_grp text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; n int;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  insert into lc_auction_players (auction_id, player_id, base, role, grp, ord)
    select p_a, x, p_base, nullif(trim(p_role), ''), nullif(trim(p_grp), ''), (select coalesce(max(ord), 0) from lc_auction_players where auction_id = p_a) + row_number() over ()
    from unnest(p_players) x where exists (select 1 from lc_players where id = x)
    on conflict do nothing;
  get diagnostics n = row_count;
  update lc_auctions set rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true, 'added', n);
end $$;

-- একজন খেলোয়াড়ের ভিত্তিমূল্য, ভূমিকা, সেট বদলানো
create or replace function lc_auction_edit(p_a uuid, p_player uuid, p_base int, p_role text, p_grp text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  update lc_auction_players set base = case when p_base is null or p_base < 0 then null else p_base end, role = nullif(trim(p_role), ''), grp = nullif(trim(p_grp), '')
    where auction_id = p_a and player_id = p_player and status <> 'sold';
  update lc_auctions set rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true);
end $$;

drop function if exists lc_auction_next(uuid, uuid);
create or replace function lc_auction_next(p_a uuid, p_player uuid default null, p_grp text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; pl lc_auction_players;
begin
  select * into a from lc_auctions where id = p_a for update;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.cur_player is not null then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  if p_player is null then
    select * into pl from lc_auction_players where auction_id = p_a and status = 'pool' and (p_grp is null or grp = p_grp) order by ord, random() limit 1;
    if not found then
      select * into pl from lc_auction_players where auction_id = p_a and status = 'unsold' and (p_grp is null or grp = p_grp) order by random() limit 1;
    end if;
  else
    select * into pl from lc_auction_players where auction_id = p_a and player_id = p_player and status <> 'sold';
  end if;
  if pl.player_id is null then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  update lc_auctions set status = 'live', cur_player = pl.player_id, cur_bid = coalesce(pl.base, a.base), cur_team = null, cur_at = now(), call = 0, rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true, 'player', pl.player_id);
end $$;

-- ডাক: শুধু হোস্ট বা সেই দলের অনুমোদিত বিডার
create or replace function lc_auction_bid(p_a uuid, p_team uuid, p_rev int default null, p_bid int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; nb int; mx int; cnt int; boss boolean; who text;
begin
  select * into a from lc_auctions where id = p_a for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'missing'); end if;
  boss := lc_can('tournament', a.tournament_id);
  select name into who from lc_auction_bidders where auction_id = p_a and team_id = p_team and user_id = auth.uid();
  if not boss and not found then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.status = 'done' then return jsonb_build_object('ok', false, 'error', 'idle'); end if;
  if not exists (select 1 from lc_tournament_teams where tournament_id = a.tournament_id and team_id = p_team) then return jsonb_build_object('ok', false, 'error', 'team'); end if;
  if a.cur_player is null then return jsonb_build_object('ok', false, 'error', 'idle'); end if;
  if p_rev is not null and p_rev <> a.rev then return jsonb_build_object('ok', false, 'error', 'stale', 'rev', a.rev); end if;
  if a.cur_team = p_team then return jsonb_build_object('ok', false, 'error', 'leading'); end if;
  nb := case when a.cur_team is null then a.cur_bid else a.cur_bid + lc_auction_step(a, a.cur_bid) end;
  if boss and p_bid is not null then
    if p_bid < nb then return jsonb_build_object('ok', false, 'error', 'low'); end if;
    nb := p_bid;
  end if;
  mx := lc_auction_maxbid(p_a, p_team);
  if nb > mx then return jsonb_build_object('ok', false, 'error', 'budget', 'left', mx); end if;
  if a.max_players > 0 then
    select count(*) into cnt from lc_auction_players where auction_id = p_a and team_id = p_team and status = 'sold';
    if cnt >= a.max_players then return jsonb_build_object('ok', false, 'error', 'full'); end if;
  end if;
  update lc_auctions set cur_bid = nb, cur_team = p_team, cur_at = now(), call = 0, rev = rev + 1 where id = p_a;
  insert into lc_auction_bids (auction_id, player_id, team_id, bid, by_name) values (p_a, a.cur_player, p_team, nb, who);
  return jsonb_build_object('ok', true, 'bid', nb, 'rev', a.rev + 1);
end $$;

-- হোস্টের ঘোষণা
create or replace function lc_auction_call(p_a uuid, p_call int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  select * into a from lc_auctions where id = p_a for update;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.cur_player is null then return jsonb_build_object('ok', false, 'error', 'idle'); end if;
  if p_call not in (0, 1, 2) then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  update lc_auctions set call = p_call, rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true);
end $$;

-- পেডল: দলের বিডার হওয়ার লিংক (৭ দিন)
create or replace function lc_auction_paddle(p_a uuid, p_team uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions; t text;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not lc_can('tournament', a.tournament_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not exists (select 1 from lc_tournament_teams where tournament_id = a.tournament_id and team_id = p_team) then return jsonb_build_object('ok', false, 'error', 'team'); end if;
  delete from lc_auction_paddles where expires_at < now();
  t := substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
  insert into lc_auction_paddles (token, auction_id, team_id) values (t, p_a, p_team);
  return jsonb_build_object('ok', true, 'token', t);
end $$;

create or replace function lc_auction_join(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k lc_auction_paddles; nm text;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  select * into k from lc_auction_paddles where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  if k.expires_at < now() then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  select nullif(trim(display_name), '') into nm from profiles where id = auth.uid();
  insert into lc_auction_bidders (auction_id, team_id, user_id, name) values (k.auction_id, k.team_id, auth.uid(), nm)
    on conflict (auction_id, user_id) do update set team_id = excluded.team_id, name = excluded.name;
  update lc_auctions set rev = rev + 1 where id = k.auction_id;
  return jsonb_build_object('ok', true, 'auction', k.auction_id, 'team', k.team_id,
    'tournament', (select tournament_id from lc_auctions where id = k.auction_id));
end $$;

create or replace function lc_auction_unbid(p_a uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a lc_auctions;
begin
  select * into a from lc_auctions where id = p_a;
  if not found or not (lc_can('tournament', a.tournament_id) or p_user = auth.uid()) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  delete from lc_auction_bidders where auction_id = p_a and user_id = p_user;
  update lc_auctions set rev = rev + 1 where id = p_a;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function lc_auction_setup(uuid, int, int, int, int, int, int, jsonb, text), lc_auction_add(uuid, uuid[], int, text, text),
  lc_auction_edit(uuid, uuid, int, text, text), lc_auction_next(uuid, uuid, text), lc_auction_bid(uuid, uuid, int, int), lc_auction_call(uuid, int),
  lc_auction_paddle(uuid, uuid), lc_auction_join(text), lc_auction_unbid(uuid, uuid) from public, anon;
grant execute on function lc_auction_setup(uuid, int, int, int, int, int, int, jsonb, text), lc_auction_add(uuid, uuid[], int, text, text),
  lc_auction_edit(uuid, uuid, int, text, text), lc_auction_next(uuid, uuid, text), lc_auction_bid(uuid, uuid, int, int), lc_auction_call(uuid, int),
  lc_auction_paddle(uuid, uuid), lc_auction_join(text), lc_auction_unbid(uuid, uuid) to authenticated;
grant execute on function lc_auction_maxbid(uuid, uuid) to anon, authenticated;
