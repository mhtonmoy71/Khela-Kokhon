-- ═══════════════════════════════════════════════════════════════
--  লোকাল ক্রিকেট: নাম লিখে খেলা কখনের নিবন্ধিত মানুষ খোঁজা (খেলোয়াড়, অ্যাডমিন, স্কোরার যোগ করতে)
--  আগে supabase/local_cricket.sql আর leaderboard_avatars.sql (user_avatar) চালানো থাকতে হবে।
--  Supabase → SQL Editor-এ একবার চালাতে হবে; আবার চালালেও ক্ষতি নেই।
-- ═══════════════════════════════════════════════════════════════

create extension if not exists pg_trgm;

-- বানানের ছোটখাটো ভুল মাফ করতে নাম "সাধারণ রূপে": কার-চিহ্ন, হসন্ত, নুক্তা, ফাঁকা বাদ;
-- য় বাদ, শব্দের মাঝের স্বরবর্ণ বাদ; শ/ষ → স, ণ → ন, য → জ, ঈ → ই, ঊ → উ, আ → অ, ৎ → ত
-- (রাকিব/রকিব, সাকিব/শাকিব, জুয়েল/জুএল একই ধরা হয়)
create or replace function lc_norm(t text) returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(
    translate(regexp_replace(lower(coalesce(t, '')), 'য\u09BC|\u09DF', '', 'g'), 'শষণযঈঊআৎঐঔ', 'সসনজইউঅতএও'),
    '[\u0981\u0982\u0983\u09BC\u09BE-\u09CC\u09CD\u09D7.\-_'']', '', 'g'),
    '(\S)[অইউএও]+', '\1', 'g'),
    '\s+', ' ', 'g'))
$$;

-- নাম দিয়ে খোঁজা (লগইন করা ব্যবহারকারীরাই; বড়জোর ৬ জন): নাম, ছবি, খেলোয়াড়-সারি থাকলে তার id
create or replace function lc_search_users(p_q text) returns jsonb
language sql stable security definer set search_path = public as $$
  with q as (select lc_norm(p_q) n, lower(trim(coalesce(p_q, ''))) raw),
  c as (
    select p.id, p.display_name, lc_norm(p.display_name) nn,
      greatest(similarity(lc_norm(p.display_name), q.n), word_similarity(q.n, lc_norm(p.display_name)),
               case when lower(p.display_name) like q.raw || '%' then 1 when lc_norm(p.display_name) like q.n || '%' then 0.9 else 0 end) score
    from profiles p, q
    where auth.uid() is not null and char_length(q.raw) >= 2 and q.n <> '' and p.display_name is not null
      and (lc_norm(p.display_name) like '%' || q.n || '%'
        or similarity(lc_norm(p.display_name), q.n) > 0.25
        or word_similarity(q.n, lc_norm(p.display_name)) > 0.4)
    order by score desc, p.display_name
    limit 6
  )
  select coalesce(jsonb_agg(jsonb_build_object('user_id', c.id, 'name', c.display_name, 'avatar', user_avatar(c.id),
    'player_id', (select pl.id from lc_players pl where pl.user_id = c.id)) order by c.score desc, c.display_name), '[]')
  from c
$$;

-- নিবন্ধিত কারও খেলোয়াড়-সারি (না থাকলে তাঁর নামে খোলা), যাতে রান-উইকেট তাঁর প্রোফাইলে জমা হয়
create or replace function lc_player_for_user(p_user uuid) returns lc_players
language plpgsql security definer set search_path = public as $$
declare pl lc_players; nm text;
begin
  if auth.uid() is null then raise exception 'login'; end if;
  select * into pl from lc_players where user_id = p_user;
  if found then return pl; end if;
  select display_name into nm from profiles where id = p_user;
  if nm is null then raise exception 'nouser'; end if;
  insert into lc_players (user_id, name, created_by) values (p_user, left(nm, 60), auth.uid()) returning * into pl;
  return pl;
end $$;

-- খোঁজা থেকে বেছে নেওয়া মানুষকে অ্যাডমিন বা স্কোরার করা (ইমেইল লাগে না)
create or replace function lc_add_admin_user(p_scope text, p_id uuid, p_user uuid, p_role text default 'admin') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not lc_can(p_scope, p_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_role not in ('admin', 'scorer') then return jsonb_build_object('ok', false, 'error', 'role'); end if;
  if not exists (select 1 from auth.users where id = p_user) then return jsonb_build_object('ok', false, 'error', 'nouser'); end if;
  insert into lc_admins (scope, scope_id, user_id, role, added_by) values (p_scope, p_id, p_user, p_role, auth.uid())
    on conflict (scope, scope_id, user_id) do update set role = excluded.role;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function lc_search_users(text), lc_player_for_user(uuid), lc_add_admin_user(text, uuid, uuid, text) to authenticated;
