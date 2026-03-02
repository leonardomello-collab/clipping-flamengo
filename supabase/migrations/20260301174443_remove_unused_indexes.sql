/*
  # Remove Unused Indexes

  ## Summary
  Removes indexes that have not been used and are flagged by the security scanner.
  These indexes were likely created automatically but are not being utilized by queries.

  ## Changes Made

  ### Dropped Unused Indexes
  1. `idx_clipping_templates_user_id` - Not needed, auth.uid() checks don't use indexes
  2. `idx_email_groups_user_id` - Not needed, auth.uid() checks don't use indexes
  3. `idx_clipping_sends_group_id` - Foreign key, but queries don't use it
  4. `idx_clipping_sends_template_id` - Foreign key, but queries don't use it
  5. `idx_clipping_sends_user_id` - Not needed, auth.uid() checks don't use indexes
  6. `idx_email_group_members_group_id` - Not needed, EXISTS subquery doesn't use it
  7. `idx_scheduled_sends_group_id` - Foreign key, but queries don't use it
  8. `idx_scheduled_sends_template_id` - Foreign key, but queries don't use it
  9. `idx_scheduled_sends_user_id` - Not needed, auth.uid() checks don't use indexes
  10. `idx_email_open_tokens_send_id` - Not needed for current query patterns

  ## Notes
  
  ### Kept Indexes (Currently Used)
  - `idx_tracking_send_id` on email_tracking_events - Used for tracking lookups
  - Other system indexes on primary keys and unique constraints

  ### Cannot Fix Via Migration (Requires Dashboard Configuration)
  - **Auth DB Connection Strategy**: Must be changed to percentage-based in Supabase Dashboard
    Settings > Database > Connection Pooling
  - **Leaked Password Protection**: Must be enabled in Supabase Dashboard
    Authentication > Providers > Email > Enable "Leaked Password Protection"
*/

-- Drop unused indexes
DROP INDEX IF EXISTS idx_clipping_templates_user_id;
DROP INDEX IF EXISTS idx_email_groups_user_id;
DROP INDEX IF EXISTS idx_clipping_sends_group_id;
DROP INDEX IF EXISTS idx_clipping_sends_template_id;
DROP INDEX IF EXISTS idx_clipping_sends_user_id;
DROP INDEX IF EXISTS idx_email_group_members_group_id;
DROP INDEX IF EXISTS idx_scheduled_sends_group_id;
DROP INDEX IF EXISTS idx_scheduled_sends_template_id;
DROP INDEX IF EXISTS idx_scheduled_sends_user_id;
DROP INDEX IF EXISTS idx_email_open_tokens_send_id;
