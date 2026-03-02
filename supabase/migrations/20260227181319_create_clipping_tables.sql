/*
  # Create News Clipping Platform Tables

  1. New Tables
    - `news_articles` - stores news articles (from BigQuery or mock data)
      - `id` (uuid, primary key)
      - `title` (text) - article headline
      - `link` (text) - URL to original article
      - `source` (text) - news portal name
      - `published_at` (timestamptz) - publication date
      - `image` (text) - image URL
      - `conteudo` (text) - article content
      - `risco_crise` (text) - crisis risk level
      - `theme` (text) - AI-assigned theme group
      - `created_at` (timestamptz)

    - `clipping_templates` - layout/style templates
      - `id` (uuid, primary key)
      - `name` (text) - template name
      - `styles` (jsonb) - CSS/style configuration
      - `is_active` (boolean) - currently active template
      - `user_id` (uuid) - owner
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)

    - `email_groups` - email distribution groups
      - `id` (uuid, primary key)
      - `name` (text) - group name
      - `description` (text) - group description
      - `user_id` (uuid) - owner
      - `created_at` (timestamptz)

    - `email_group_members` - members within groups
      - `id` (uuid, primary key)
      - `group_id` (uuid, FK to email_groups)
      - `email` (text) - member email
      - `name` (text) - member name
      - `created_at` (timestamptz)

    - `clipping_sends` - history of sent clippings
      - `id` (uuid, primary key)
      - `template_id` (uuid, FK to clipping_templates)
      - `group_id` (uuid, FK to email_groups)
      - `subject` (text) - email subject
      - `html_content` (text) - rendered HTML
      - `articles_count` (integer)
      - `status` (text) - sent/failed/test
      - `sent_at` (timestamptz)
      - `user_id` (uuid) - who sent it

    - `scheduled_sends` - scheduled automatic sends
      - `id` (uuid, primary key)
      - `template_id` (uuid, FK to clipping_templates)
      - `group_id` (uuid, FK to email_groups)
      - `schedule_time` (time) - daily send time
      - `is_active` (boolean)
      - `last_sent_at` (timestamptz)
      - `user_id` (uuid) - owner
      - `created_at` (timestamptz)

  2. Security
    - RLS enabled on all tables
    - Policies restrict access to authenticated users who own the data
*/

-- News articles table
CREATE TABLE IF NOT EXISTS news_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  link text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT '',
  published_at timestamptz NOT NULL DEFAULT now(),
  image text DEFAULT '',
  conteudo text DEFAULT '',
  risco_crise text DEFAULT 'baixo',
  theme text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE news_articles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read news"
  ON news_articles FOR SELECT
  TO authenticated
  USING (true);

-- Clipping templates table
CREATE TABLE IF NOT EXISTS clipping_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT 'Novo Template',
  styles jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean DEFAULT false,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE clipping_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own templates"
  ON clipping_templates FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own templates"
  ON clipping_templates FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own templates"
  ON clipping_templates FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own templates"
  ON clipping_templates FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Email groups table
CREATE TABLE IF NOT EXISTS email_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL DEFAULT '',
  description text DEFAULT '',
  user_id uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE email_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own groups"
  ON email_groups FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own groups"
  ON email_groups FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own groups"
  ON email_groups FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own groups"
  ON email_groups FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Email group members table
CREATE TABLE IF NOT EXISTS email_group_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES email_groups(id) ON DELETE CASCADE,
  email text NOT NULL DEFAULT '',
  name text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE email_group_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read members of own groups"
  ON email_group_members FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM email_groups
      WHERE email_groups.id = email_group_members.group_id
      AND email_groups.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert members to own groups"
  ON email_group_members FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM email_groups
      WHERE email_groups.id = email_group_members.group_id
      AND email_groups.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update members of own groups"
  ON email_group_members FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM email_groups
      WHERE email_groups.id = email_group_members.group_id
      AND email_groups.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM email_groups
      WHERE email_groups.id = email_group_members.group_id
      AND email_groups.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete members of own groups"
  ON email_group_members FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM email_groups
      WHERE email_groups.id = email_group_members.group_id
      AND email_groups.user_id = auth.uid()
    )
  );

-- Clipping sends history table
CREATE TABLE IF NOT EXISTS clipping_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid REFERENCES clipping_templates(id),
  group_id uuid REFERENCES email_groups(id),
  subject text NOT NULL DEFAULT '',
  html_content text DEFAULT '',
  articles_count integer DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  sent_at timestamptz DEFAULT now(),
  user_id uuid NOT NULL REFERENCES auth.users(id)
);

ALTER TABLE clipping_sends ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own sends"
  ON clipping_sends FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own sends"
  ON clipping_sends FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Scheduled sends table
CREATE TABLE IF NOT EXISTS scheduled_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid REFERENCES clipping_templates(id),
  group_id uuid REFERENCES email_groups(id),
  schedule_time time NOT NULL DEFAULT '08:00:00',
  is_active boolean DEFAULT false,
  last_sent_at timestamptz,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE scheduled_sends ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own schedules"
  ON scheduled_sends FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own schedules"
  ON scheduled_sends FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own schedules"
  ON scheduled_sends FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own schedules"
  ON scheduled_sends FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);