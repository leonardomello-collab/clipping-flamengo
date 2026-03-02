/*
  # Create Email Tracking Table

  1. New Tables
    - `email_tracking_events` - stores email delivery, open, and click events
      - `id` (uuid, primary key)
      - `send_id` (uuid, FK to clipping_sends) - which clipping send this relates to
      - `resend_email_id` (text) - Resend's email ID for correlation
      - `recipient` (text) - email address of recipient
      - `event_type` (text) - delivered/opened/clicked/bounced/complained
      - `link_url` (text) - which link was clicked (for click events)
      - `user_agent` (text) - browser/client info
      - `created_at` (timestamptz)

  2. Changes to existing tables
    - Add `resend_email_ids` (jsonb) to `clipping_sends` to track Resend IDs

  3. Security
    - RLS enabled on email_tracking_events
    - Only authenticated users who own the related send can read events
*/

CREATE TABLE IF NOT EXISTS email_tracking_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  send_id uuid REFERENCES clipping_sends(id) ON DELETE CASCADE,
  resend_email_id text DEFAULT '',
  recipient text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT '',
  link_url text DEFAULT '',
  user_agent text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE email_tracking_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read tracking events of own sends"
  ON email_tracking_events FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM clipping_sends
      WHERE clipping_sends.id = email_tracking_events.send_id
      AND clipping_sends.user_id = auth.uid()
    )
  );

CREATE POLICY "Service role can insert tracking events"
  ON email_tracking_events FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM clipping_sends
      WHERE clipping_sends.id = email_tracking_events.send_id
      AND clipping_sends.user_id = auth.uid()
    )
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'clipping_sends' AND column_name = 'resend_email_ids'
  ) THEN
    ALTER TABLE clipping_sends ADD COLUMN resend_email_ids jsonb DEFAULT '[]'::jsonb;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_tracking_send_id ON email_tracking_events(send_id);
CREATE INDEX IF NOT EXISTS idx_tracking_resend_id ON email_tracking_events(resend_email_id);
CREATE INDEX IF NOT EXISTS idx_tracking_event_type ON email_tracking_events(event_type);