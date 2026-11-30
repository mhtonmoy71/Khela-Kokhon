-- লোকাল ক্রিকেট: দল আর খেলোয়াড়ের বাংলা নাম।
-- অ্যাপ বাংলায় থাকলে name_bn দেখায়, না থাকলে আসল নাম। দলের অ্যাডমিন বা খেলোয়াড় নিজে "নাম বদলান" থেকে বসাতে পারেন।
alter table lc_teams add column if not exists name_bn text;
alter table lc_players add column if not exists name_bn text;
