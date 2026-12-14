-- ব্যবহারকারী আর টেস্টারদের মতামত (যোগাযোগ পাতার "মতামত দিন" ফর্ম, /api/log লেখে)
-- শুধু সার্ভার (সার্ভিস রোল) লেখে আর পড়ে; অ্যাডমিন প্যানেলের "মতামত" ট্যাবে দেখা যায়
create table if not exists feedback (
  id bigint generated always as identity primary key,
  kind text not null default 'idea',     -- bug / idea / like
  body text not null,
  contact text,                          -- ইচ্ছা হলে ইমেইল বা ফোন
  user_id uuid,
  name text,
  via text,                              -- app / web
  url text, ua text, build text,
  done boolean not null default false,   -- অ্যাডমিন "কাজ হয়েছে" চিহ্ন দিলে
  created_at timestamptz not null default now()
);
alter table feedback enable row level security;  -- কোনো ব্যবহারকারী সরাসরি পড়তে/লিখতে পারে না
