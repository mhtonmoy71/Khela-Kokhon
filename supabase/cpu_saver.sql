-- ভার্সেলের সিপিইউ বাঁচানো: খেলা না থাকলে লাইভ আর কুইক-সিঙ্ক কাজ ভার্সেলকে ডাকবে না
--
-- আগে: kk-live প্রতি মিনিটে, kk-quick-sync প্রতি ২ মিনিটে — দিনে ২৪ ঘণ্টা (মাসে ~৬৫,০০০ ডাক)
-- এখন: ম্যাচের সময়ের কাছাকাছি আগের মতোই ঘনঘন; বাকি সময় শুধু প্রতি ৩০ মিনিটে একবার
--   (দিনের রিমাইন্ডার, API-র খোঁজ, খেলার সময় বদল ধরার জন্য)
-- খেলা আছে কিনা দেখাটা Supabase নিজেই করে, তাতে ভার্সেলের কোনো খরচ নেই।
--
-- CRON_SECRET আলাদা করে বসাতে হবে না: আগের কাজ থেকেই তুলে নেওয়া হয়।
-- Supabase → SQL Editor-এ পুরোটা পেস্ট করে Run চাপুন।

do $$
declare
  live_secret  text;
  quick_secret text;
begin
  select (regexp_match(command, $re$'Bearer ' \|\| '([^']+)'$re$))[1] into live_secret
    from cron.job where jobname = 'kk-live';
  select (regexp_match(command, $re$'Bearer ' \|\| '([^']+)'$re$))[1] into quick_secret
    from cron.job where jobname = 'kk-quick-sync';
  if live_secret is null or quick_secret is null then
    raise exception 'আগের kk-live / kk-quick-sync কাজ বা তার CRON_SECRET পাওয়া যায়নি';
  end if;

  -- লাইভ: শুরুর ৭৫ মিনিট আগে থেকে শুরুর ৪ ঘণ্টা পর পর্যন্ত প্রতি মিনিটে (api/live.js-এর জানালার সমান)
  perform cron.unschedule(jobid) from cron.job where jobname = 'kk-live';
  perform cron.schedule('kk-live', '* * * * *', format($job$
    select net.http_get(
      url := 'https://khelakokhon.com/api/live',
      headers := jsonb_build_object('Authorization', 'Bearer ' || %L),
      timeout_milliseconds := 30000)
    where extract(minute from now())::int %% 30 = 0
       or exists (select 1 from public.matches
                  where utc_date between now() - interval '4 hours' and now() + interval '75 minutes');
  $job$, live_secret));

  -- কুইক সিঙ্ক: শুরুর ২ ঘণ্টা আগে থেকে শুরুর ৪ ঘণ্টা পর পর্যন্ত প্রতি ২ মিনিটে
  perform cron.unschedule(jobid) from cron.job where jobname = 'kk-quick-sync';
  perform cron.schedule('kk-quick-sync', '*/2 * * * *', format($job$
    select net.http_get(
      url := 'https://khelakokhon.com/api/sync?mode=quick',
      headers := jsonb_build_object('Authorization', 'Bearer ' || %L),
      timeout_milliseconds := 30000)
    where extract(minute from now())::int %% 30 = 0
       or exists (select 1 from public.matches
                  where utc_date between now() - interval '4 hours' and now() + interval '2 hours');
  $job$, quick_secret));
end $$;

-- যাচাই: দুটো কাজ নতুন নিয়মে আছে কিনা (secret দেখা যাবে, তাই এই ফলাফল কাউকে পাঠাবেন না)
select jobname, schedule, active from cron.job where jobname in ('kk-live', 'kk-quick-sync');
