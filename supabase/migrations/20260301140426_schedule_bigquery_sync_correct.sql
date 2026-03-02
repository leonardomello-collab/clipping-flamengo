/*
  # Schedule BigQuery sync every 15 minutes (corrected)

  Creates a pg_cron job that fires every 15 minutes and calls the
  sync-bigquery Edge Function via net.http_post (pg_net).

  The supabase_url and anon_key are read from app_config at runtime.
*/

SELECT cron.schedule(
  'sync-bigquery-every-15min',
  '*/15 * * * *',
  $$
    SELECT net.http_post(
      url := (SELECT value FROM app_config WHERE key = 'supabase_url') || '/functions/v1/sync-bigquery',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (SELECT value FROM app_config WHERE key = 'supabase_anon_key')
      ),
      body := '{}'::jsonb
    );
  $$
);
