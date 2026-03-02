/*
  # Configure timezone and scheduled sends automation

  1. Configuration
    - Set PostgreSQL timezone to America/Sao_Paulo (Rio de Janeiro timezone)

  2. Automation
    - Creates a pg_cron job that runs every minute
    - Calls the process-scheduled-sends Edge Function to check and execute scheduled sends
    - Edge function uses Rio de Janeiro timezone to match schedule times

  3. Notes
    - The cron job runs every minute to ensure precise timing
    - The edge function filters schedules by current HH:MM in Rio timezone
    - Schedules are only processed once per minute when time matches
*/

ALTER DATABASE postgres SET timezone TO 'America/Sao_Paulo';

SELECT cron.schedule(
  'process-scheduled-sends-every-minute',
  '* * * * *',
  $cron$
    SELECT net.http_post(
      url := (SELECT value FROM app_config WHERE key = 'supabase_url') || '/functions/v1/process-scheduled-sends',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (SELECT value FROM app_config WHERE key = 'supabase_anon_key')
      ),
      body := '{}'::jsonb
    );
  $cron$
);