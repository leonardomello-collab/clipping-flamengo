/*
  # Allow webhook inserts to tracking events

  1. Security Changes
    - Add INSERT policy for anon role on email_tracking_events
      so the webhook edge function (using service role internally) can insert events
    - The webhook validates the Resend email ID exists before inserting
*/

CREATE POLICY "Webhook can insert tracking events"
  ON email_tracking_events FOR INSERT
  TO anon
  WITH CHECK (resend_email_id != '' AND recipient != '');