/*
  # Add open_token to email_tracking_events and open_tokens table

  1. New Table
    - `email_open_tokens`
      - `token` (text, primary key) - unique UUID per recipient per send
      - `send_id` (uuid) - reference to clipping_sends
      - `recipient` (text) - email address of recipient
      - `used` (boolean, default false) - whether this token was already used
      - `created_at` (timestamptz)

  2. Purpose
    - Each email sent gets a unique token embedded in the tracking pixel URL
    - Token is marked as used on first open, preventing duplicate opens from
      email pre-fetchers or security scanners that load images server-side
    - Bot UA filtering remains as secondary defense

  3. Security
    - Enable RLS
    - Insert allowed for service role only (via edge function)
    - No user-facing read/write policies needed (service role handles all access)
*/

CREATE TABLE IF NOT EXISTS email_open_tokens (
  token text PRIMARY KEY,
  send_id uuid NOT NULL REFERENCES clipping_sends(id) ON DELETE CASCADE,
  recipient text NOT NULL,
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE email_open_tokens ENABLE ROW LEVEL SECURITY;
