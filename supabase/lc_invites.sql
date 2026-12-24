-- লোকাল ক্রিকেট: কিউআর কোডে স্কোরার/অ্যাডমিন যোগ
-- অ্যাডমিন একটা আমন্ত্রণ টোকেন বানান (২৪ ঘণ্টা মেয়াদ), কিউআর স্ক্যান করে লগইন করা মানুষ সেটা দিলে তিনি সেই ম্যাচ/টুর্নামেন্ট/দলের স্কোরার বা অ্যাডমিন হন
create table if not exists lc_invites (
  token      text primary key,
  scope      text not null check (scope in ('team', 'tournament', 'match')),
  scope_id   uuid not null,
  role       text not null default 'scorer' check (role in ('admin', 'scorer')),
  created_by uuid default auth.uid(),
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz default now()
);
alter table lc_invites enable row level security;   -- সরাসরি কেউ পড়তে পারে না, শুধু নিচের ফাংশন দিয়ে

create or replace function lc_make_invite(p_scope text, p_id uuid, p_role text default 'scorer') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not lc_can(p_scope, p_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_role not in ('admin', 'scorer') then return jsonb_build_object('ok', false, 'error', 'role'); end if;
  delete from lc_invites where expires_at < now();
  t := substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
  insert into lc_invites (token, scope, scope_id, role) values (t, p_scope, p_id, p_role);
  return jsonb_build_object('ok', true, 'token', t, 'expires_at', now() + interval '24 hours');
end $$;

create or replace function lc_use_invite(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i lc_invites;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'error', 'login'); end if;
  select * into i from lc_invites where token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid'); end if;
  if i.expires_at < now() then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  insert into lc_admins (scope, scope_id, user_id, role, added_by) values (i.scope, i.scope_id, auth.uid(), i.role, i.created_by)
    on conflict (scope, scope_id, user_id) do update set role = case when lc_admins.role = 'admin' then 'admin' else excluded.role end;
  return jsonb_build_object('ok', true, 'scope', i.scope, 'id', i.scope_id, 'role', i.role);
end $$;

revoke all on function lc_make_invite(text, uuid, text), lc_use_invite(text) from public, anon;
grant execute on function lc_make_invite(text, uuid, text), lc_use_invite(text) to authenticated;
