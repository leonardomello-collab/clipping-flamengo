/*
  # Allow service role to manage news_articles

  The sync-bigquery Edge Function runs with the service role key and needs to
  delete old articles and insert fresh ones from BigQuery. The existing RLS
  policies only allow authenticated users to SELECT.

  Changes:
  - Add INSERT policy for service role on news_articles
  - Add DELETE policy for service role on news_articles
  
  The service role bypasses RLS by default in Supabase, so this is mainly
  documentation — but we explicitly confirm RLS is set correctly.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'news_articles' AND policyname = 'Service role can insert news'
  ) THEN
    CREATE POLICY "Service role can insert news"
      ON news_articles FOR INSERT
      TO service_role
      WITH CHECK (true);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'news_articles' AND policyname = 'Service role can delete news'
  ) THEN
    CREATE POLICY "Service role can delete news"
      ON news_articles FOR DELETE
      TO service_role
      USING (true);
  END IF;
END $$;
