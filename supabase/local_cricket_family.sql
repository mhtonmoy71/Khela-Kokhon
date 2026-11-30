-- লোকাল ক্রিকেট: ক্লাবের ভেতরের দল (যেমন এসপিএলের চার দল Cricket Syndicate-এর অধীনে)
-- ক্লাবের পাতায় ক্লাব আর তার সব দলের ম্যাচ, পরিসংখ্যান একসাথে দেখায়।
alter table lc_teams add column if not exists parent_id uuid references lc_teams(id) on delete set null;
create index if not exists lc_teams_parent on lc_teams(parent_id);

-- এসপিএলের চার দল (Kings, Royals, Warriors, Strikers) → Cricket Syndicate
update lc_teams set parent_id = 'afda6f97-bed4-54ba-b408-70afdc4c7a04'
where id in ('98a387d7-eb6f-585f-9822-c372b4a0afd0', '4cb40c41-aa63-5dde-b7d5-1939a850faa2', 'ec2b29d0-8473-5e2b-8ec1-3d4d35502390', '11f899b4-98c3-50cf-936e-615bb1c2fe3a');
