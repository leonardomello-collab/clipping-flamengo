# Configuração da Sincronização com BigQuery

Este guia explica como configurar a Edge Function do Supabase para sincronizar notícias do BigQuery.

## Passo 1: Preparar o Arquivo da Edge Function

1. Acesse seu projeto no Supabase em [app.supabase.com](https://app.supabase.com)
2. Vá para **Edge Functions** no menu lateral
3. Clique em **Create a new function**
4. Nomeie a função como `sync-bigquery`
5. Copie o conteúdo do arquivo `supabase-edge-function-sync-bigquery.ts` e cole na função

## Passo 2: Configurar as Variáveis de Ambiente

As variáveis de ambiente precisam ser configuradas no Supabase para que a Edge Function acesse o BigQuery.

### Opção A: Via Supabase Dashboard (Recomendado)

1. Acesse seu projeto no Supabase
2. Vá para **Settings** → **Edge Functions**
3. Procure pela seção **Environment Variables**
4. Adicione as seguintes variáveis:

```
BQ_PROJECT_ID = flamengo-tv-459015
BQ_DATASET_ID = noticias
BQ_TABLE_ID = noticias_filtradas
BQ_SERVICE_ACCOUNT_JSON = (copie todo o conteúdo do arquivo JSON abaixo)
```

### Para a variável `BQ_SERVICE_ACCOUNT_JSON`:

1. Copie todo o conteúdo do arquivo `flamengo-tv-service-account.json`
2. Cole como uma única linha no Supabase (remova quebras de linha)
3. Ou use o formato JSON completo se o Supabase permitir

**Exemplo (em uma única linha):**
```
{"type":"service_account","project_id":"flamengo-tv-459015",...}
```

## Passo 3: Testar a Edge Function

1. Acesse a função `sync-bigquery` no Supabase
2. Clique em **Invoke** ou **Test**
3. Use o método **POST**
4. Você deve receber uma resposta como:
```json
{
  "success": true,
  "message": "X notícias sincronizadas com sucesso",
  "count": X
}
```

## Passo 4: Configurar Sincronização Automática (Opcional)

Para sincronizar automaticamente em horários específicos:

1. Vá para **Database** → **Webhooks** no Supabase
2. Ou use uma ferramenta externa como **Zapier** ou **n8n** para chamar a Edge Function em horários específicos

### Exemplo com cURL (para testar):
```bash
curl -X POST https://seu-projeto.supabase.co/functions/v1/sync-bigquery \
  -H "Authorization: Bearer seu-anon-key" \
  -H "Content-Type: application/json"
```

## Passo 5: Verificar os Dados no Supabase

1. Vá para **Database** → **Tables**
2. Selecione a tabela `news`
3. Você deve ver as notícias sincronizadas do BigQuery

## Troubleshooting

### Erro: "Could not find the table"
- Verifique se o `BQ_PROJECT_ID`, `BQ_DATASET_ID` e `BQ_TABLE_ID` estão corretos
- Confirme que a service account tem permissão para acessar a tabela

### Erro: "Invalid JWT"
- Verifique se o `BQ_SERVICE_ACCOUNT_JSON` foi copiado corretamente
- Certifique-se de que não há quebras de linha extras

### Erro: "Unauthorized"
- Verifique se a service account tem permissão no BigQuery
- No Google Cloud Console, vá para **IAM** e confirme que a service account tem o papel `BigQuery Data Viewer`

## Próximas Etapas

Após configurar a sincronização:

1. **Teste a aplicação**: Faça login na aplicação Clipping Flamengo e verifique se as notícias aparecem
2. **Configure o agendamento**: Use a aba "Agendamento" para agendar envios automáticos
3. **Personalize templates**: Customize o template de email na aba "Template"

## Suporte

Se encontrar problemas, verifique:
- Os logs da Edge Function no Supabase (Functions → Logs)
- As permissões da service account no Google Cloud
- A conectividade entre Supabase e BigQuery
