-- Keeps the API awake: Render's free plan stops a web service after 15 minutes without a request.
-- Every 5 minutes, so two missed requests in a row do no harm. The timeout covers a cold start.
-- Safe to run again: a job with the same name is replaced.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'keep-api-awake',
  '*/5 * * * *',
  $$select net.http_get(url := 'https://servx-ofak.onrender.com/', timeout_milliseconds := 90000)$$
);

-- To stop it: select cron.unschedule('keep-api-awake');
