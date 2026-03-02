# Configuração de Envio de Emails - Clipping Flamengo

## Opção 1: Usar o Script Python (Recomendado para Começar)

O script `send_email.py` já está funcionando e testado. Você pode:

### 1.1 Executar Manualmente
```bash
python3 send_email.py
```

### 1.2 Agendar com Cron Job
Para sincronizar automaticamente todos os dias às 9:00 AM:

```bash
# Editar crontab
crontab -e

# Adicionar a linha (executa diariamente às 9:00)
0 9 * * * cd /home/ubuntu/clipping-flamengo && python3 send_email.py >> /var/log/clipping_email.log 2>&1
```

### 1.3 Integrar com a Aplicação
Você pode chamar o script Python desde a aplicação quando o usuário clicar em "Enviar Clipping":

```typescript
// No frontend (React)
const handleSendClipping = async () => {
  const response = await fetch('/api/send-clipping', {
    method: 'POST',
    body: JSON.stringify({
      recipients: emailGroup.emails,
      articles: selectedArticles,
      template: selectedTemplate
    })
  });
};
```

## Opção 2: Usar Edge Function do Supabase (Mais Avançado)

### 2.1 Preparar o Arquivo
O arquivo `supabase-edge-function-send-email.ts` está pronto para deploy.

### 2.2 Deploy no Supabase
```bash
# Instalar Supabase CLI
npm install -g supabase

# Fazer login
supabase login

# Criar a função
supabase functions new send-clipping-email

# Copiar o conteúdo de supabase-edge-function-send-email.ts para:
# supabase/functions/send-clipping-email/index.ts

# Deploy
supabase functions deploy send-clipping-email
```

### 2.3 Configurar Variáveis de Ambiente
No painel do Supabase, vá para **Settings** → **Secrets** e adicione:

```
GMAIL_ADDRESS=ascomflamengo@gmail.com
GMAIL_APP_PASSWORD=rgfeiwutmbaxbsjb
RESEND_API_KEY=seu_api_key_resend (opcional)
```

### 2.4 Chamar a Edge Function
```typescript
const response = await supabase.functions.invoke('send-clipping-email', {
  body: {
    schedule_id: 'xxx',
    recipient_email: 'email@example.com',
    recipient_name: 'Nome',
    template_id: 'xxx',
    articles_ids: ['xxx', 'yyy']
  }
});
```

## Opção 3: Usar Resend (Mais Simples e Confiável)

Resend é um serviço de email moderno e fácil de usar:

### 3.1 Criar Conta
1. Acesse [resend.com](https://resend.com)
2. Crie uma conta gratuita
3. Copie sua API Key

### 3.2 Instalar Biblioteca
```bash
npm install resend
```

### 3.3 Usar no Código
```typescript
import { Resend } from 'resend';

const resend = new Resend('re_xxx_your_api_key');

await resend.emails.send({
  from: 'Comunicação Flamengo <onboarding@resend.dev>',
  to: 'leonardo.mello@flamengo.com.br',
  subject: 'Clipping de Notícias',
  html: htmlContent
});
```

## Configuração Recomendada

Para começar rapidamente:

1. **Use o script Python** (`send_email.py`) para envios manuais
2. **Agende com Cron** para sincronizações automáticas diárias
3. **Depois**, quando quiser mais controle, migre para **Resend** ou **Edge Function**

## Teste de Envio

Para testar o envio de email:

```bash
# Editar o script send_email.py e alterar o email de teste
# Depois executar:
python3 send_email.py
```

## Troubleshooting

### Erro: "Login credentials invalid"
- Verifique se a senha de aplicativo do Gmail está correta
- Certifique-se de que você habilitou "Menos segurança de aplicativos" na conta Google

### Erro: "Connection refused"
- Verifique se você está usando a porta 587 (TLS)
- Verifique se o firewall permite conexões SMTP

### Email não chega
- Verifique a pasta de spam
- Verifique se o email está sendo enviado para o endereço correto
- Verifique os logs do Gmail em: https://myaccount.google.com/security

## Próximos Passos

1. Integrar o envio de emails com o botão "Enviar" na página de Preview & Envio
2. Criar histórico de envios na tabela `history`
3. Implementar agendamento de envios (tabela `schedules`)
4. Adicionar templates de email personalizados
