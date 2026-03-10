export interface NewsArticle {
  id: string;
  title: string;
  link: string;
  source: string;
  published_at: string;
  image: string;
  conteudo: string;
  theme: string;
  created_at: string;
}

export interface ThemeGroup {
  theme: string;
  headline: string;
  summary: string;
  articles: NewsArticle[];
}

export interface ClippingTemplate {
  id: string;
  name: string;
  styles: TemplateStyles;
  is_active: boolean;
  user_id: string;
  created_at: string;
  updated_at: string;
}

export interface TemplateStyles {
  headerImageUrl: string; // URL da imagem 21:9 do cabeçalho
  bodyBg: string;
  bodyTextColor: string;
  accentColor: string;
  fontFamily: string;
  headingFontSize: string;
  bodyFontSize: string;
  borderRadius: string;
  spacing: string;
  // Campos legados mantidos para compatibilidade com dados salvos anteriormente
  headerBg?: string;
  headerTextColor?: string;
  logoText?: string;
}

export interface EmailGroup {
  id: string;
  name: string;
  description: string;
  user_id: string;
  created_at: string;
}

export interface EmailGroupMember {
  id: string;
  group_id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface ClippingSend {
  id: string;
  template_id: string;
  group_id: string;
  subject: string;
  html_content: string;
  articles_count: number;
  status: string;
  sent_at: string;
  user_id: string;
  resend_email_ids: { id: string; email: string }[];
}

export interface EmailTrackingEvent {
  id: string;
  send_id: string;
  resend_email_id: string;
  recipient: string;
  event_type: string;
  link_url: string;
  user_agent: string;
  created_at: string;
}

export interface ScheduledSend {
  id: string;
  template_id: string;
  group_id: string;
  schedule_time: string;
  is_active: boolean;
  last_sent_at: string | null;
  user_id: string;
  created_at: string;
}

export type Page =
  | 'dashboard'
  | 'news'
  | 'template'
  | 'groups'
  | 'preview'
  | 'schedule'
  | 'history'
  | 'users'
  | 'intelligence';
