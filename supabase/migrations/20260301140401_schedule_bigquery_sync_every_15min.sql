/*
  # Schedule BigQuery sync every 15 minutes

  Enables pg_cron and pg_net extensions to schedule automatic HTTP calls
  to the sync-bigquery Edge Function every 15 minutes.

  1. Extensions enabled
    - `pg_net` — async HTTP requests from within Postgres
    - `pg_cron` — job scheduler for PostgreSQL

  2. Cron job created
    - Runs every 15 minutes (0, 15, 30, 45 of each hour)
    - Calls the sync-bigquery Edge Function via HTTP POST
    - Uses the anon key as Bearer token (the function is accessible with it)
*/

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

SELECT cron.schedule(
  'sync-bigquery-every-15min',
  '*/15 * * * *',
  $$
    SELECT extensions.http_post(
      url := (
        SELECT value FROM app_config WHERE key = 'supabase_url'
      ) || '/functions/v1/sync-bigquery',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (
          SELECT value FROM app_config WHERE key = 'supabase_anon_key'
        )
      ),
      body := '{}'::text
    );
  $$
);
