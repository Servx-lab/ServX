# Keeping the API awake

The API runs on Render's free plan, which stops a web service after 15 minutes without a request. The next visitor then waits for it to start.

The Supabase job `keep-api-awake` (`pg_cron` with `pg_net`) requests `https://servx-ofak.onrender.com/` every 5 minutes. It is created by `supabase/migration-supabase-keep-api-awake.sql`. Being awake also keeps the incident poller running when nobody is on the site.

## Limits

- Render gives a workspace 750 free hours a month. One service that never sleeps uses up to 744. **A second free web service in the same workspace would use up the rest, and Render then stops all of them until the next month.** Put it on a paid plan or in another workspace, or remove this job first.
- Restarts and deploys still cause short interruptions. The web app handles those (`apps/web/src/lib/serverWake.ts`).
- Update the address in the job when the API moves. On a paid Render plan the job is not needed.

## Checking and stopping

```sql
-- The last answers, kept for 6 hours
select created, status_code, timed_out, error_msg from net._http_response order by created desc limit 10;

-- Stop
select cron.unschedule('keep-api-awake');
```
