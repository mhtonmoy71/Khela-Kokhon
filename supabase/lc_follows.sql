-- লোকাল ক্রিকেট: ম্যাচ বা দল ফলো করা (নোটিফিকেশনের জন্য)
--   kind = 'match': এই ম্যাচের খবর · kind = 'team': এই দলের সব ম্যাচের খবর
-- নোটিফিকেশন পাঠায় /api/extra?type=lcpush (সার্ভিস রোল দিয়ে পড়ে)
create table if not exists public.lc_follows (
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('match', 'team')),
  target_id  uuid not null,
  created_at timestamptz default now(),
  primary key (user_id, kind, target_id)
);
create index if not exists lc_follows_target on public.lc_follows(kind, target_id);
alter table public.lc_follows enable row level security;
drop policy if exists lc_follows_own on public.lc_follows;
create policy lc_follows_own on public.lc_follows for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.lc_follows to authenticated;
