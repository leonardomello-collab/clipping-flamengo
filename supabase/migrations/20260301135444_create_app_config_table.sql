/*
  # Create app_config table for secure configuration storage

  Creates a private configuration table accessible only by the service role.
  This is used to store the BigQuery service account credentials so the
  sync-bigquery Edge Function can retrieve them at runtime.

  1. New Tables
    - `app_config` - key/value store for application configuration
      - `key` (text, primary key)
      - `value` (text) - the config value
      - `updated_at` (timestamptz)

  2. Security
    - RLS enabled, no policies for authenticated users
    - Only service role (edge functions) can read/write
*/

CREATE TABLE IF NOT EXISTS app_config (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can read app_config"
  ON app_config FOR SELECT
  TO service_role
  USING (true);

CREATE POLICY "Service role can insert app_config"
  ON app_config FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "Service role can update app_config"
  ON app_config FOR UPDATE
  TO service_role
  USING (true)
  WITH CHECK (true);
