-- Criar tabelas para a aplicação Clipping Flamengo
-- Execute este script no SQL Editor do Supabase

-- 1. Tabela de Notícias
CREATE TABLE IF NOT EXISTS public.news (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(255) NOT NULL,
  description TEXT,
  url VARCHAR(500),
  source VARCHAR(255),
  published_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Tabela de Templates de Email
CREATE TABLE IF NOT EXISTS public.templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Tabela de Grupos de Email
CREATE TABLE IF NOT EXISTS public.email_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  description TEXT,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. Tabela de Contatos no Grupo
CREATE TABLE IF NOT EXISTS public.email_group_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.email_groups(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  name VARCHAR(255),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. Tabela de Agendamentos
CREATE TABLE IF NOT EXISTS public.schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  template_id UUID REFERENCES public.templates(id) ON DELETE SET NULL,
  group_id UUID REFERENCES public.email_groups(id) ON DELETE SET NULL,
  scheduled_for TIMESTAMP WITH TIME ZONE NOT NULL,
  status VARCHAR(50) DEFAULT 'pending',
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Tabela de Clippings
CREATE TABLE IF NOT EXISTS public.clippings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  news_id UUID REFERENCES public.news(id) ON DELETE CASCADE,
  template_id UUID REFERENCES public.templates(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 7. Tabela de Histórico
CREATE TABLE IF NOT EXISTS public.history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID REFERENCES public.schedules(id) ON DELETE SET NULL,
  group_id UUID REFERENCES public.email_groups(id) ON DELETE SET NULL,
  template_id UUID REFERENCES public.templates(id) ON DELETE SET NULL,
  recipient_email VARCHAR(255),
  status VARCHAR(50),
  sent_at TIMESTAMP WITH TIME ZONE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Criar índices para melhor performance
CREATE INDEX IF NOT EXISTS idx_templates_user_id ON public.templates(user_id);
CREATE INDEX IF NOT EXISTS idx_email_groups_user_id ON public.email_groups(user_id);
CREATE INDEX IF NOT EXISTS idx_email_group_contacts_group_id ON public.email_group_contacts(group_id);
CREATE INDEX IF NOT EXISTS idx_schedules_user_id ON public.schedules(user_id);
CREATE INDEX IF NOT EXISTS idx_schedules_status ON public.schedules(status);
CREATE INDEX IF NOT EXISTS idx_clippings_user_id ON public.clippings(user_id);
CREATE INDEX IF NOT EXISTS idx_history_user_id ON public.history(user_id);

-- Habilitar RLS (Row Level Security) para segurança
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_group_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clippings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.history ENABLE ROW LEVEL SECURITY;

-- Políticas RLS para templates
CREATE POLICY "Users can view their own templates" ON public.templates
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own templates" ON public.templates
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own templates" ON public.templates
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own templates" ON public.templates
  FOR DELETE USING (auth.uid() = user_id);

-- Políticas RLS para email_groups
CREATE POLICY "Users can view their own email groups" ON public.email_groups
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own email groups" ON public.email_groups
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own email groups" ON public.email_groups
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own email groups" ON public.email_groups
  FOR DELETE USING (auth.uid() = user_id);

-- Políticas RLS para email_group_contacts
CREATE POLICY "Users can view contacts in their groups" ON public.email_group_contacts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.email_groups
      WHERE email_groups.id = email_group_contacts.group_id
      AND email_groups.user_id = auth.uid()
    )
  );
CREATE POLICY "Users can insert contacts in their groups" ON public.email_group_contacts
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.email_groups
      WHERE email_groups.id = email_group_contacts.group_id
      AND email_groups.user_id = auth.uid()
    )
  );

-- Políticas RLS para schedules
CREATE POLICY "Users can view their own schedules" ON public.schedules
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own schedules" ON public.schedules
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update their own schedules" ON public.schedules
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete their own schedules" ON public.schedules
  FOR DELETE USING (auth.uid() = user_id);

-- Políticas RLS para clippings
CREATE POLICY "Users can view their own clippings" ON public.clippings
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own clippings" ON public.clippings
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete their own clippings" ON public.clippings
  FOR DELETE USING (auth.uid() = user_id);

-- Políticas RLS para history
CREATE POLICY "Users can view their own history" ON public.history
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own history" ON public.history
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Permitir acesso anônimo à tabela de notícias (apenas leitura)
ALTER TABLE public.news ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view news" ON public.news
  FOR SELECT USING (true);

-- Mensagem de sucesso
SELECT 'Tabelas criadas com sucesso!' as message;
