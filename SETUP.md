# Setup e Reprodução do Projeto

Este documento descreve como configurar e executar o projeto localmente.

## Pré-requisitos

- Node.js 18+
- npm ou yarn
- Uma conta Supabase (projeto já existente)
- Credenciais do Google (Client Secret e Service Account)

## 1. Clonar e Instalar Dependências

```bash
git clone https://github.com/leonardomello-collab/clipping-flamengo.git
cd clipping-flamengo
npm install
```

## 2. Configurar Variáveis de Ambiente

Copie o arquivo `.env.example` para `.env` e preencha com suas credenciais Supabase:

```bash
cp .env.example .env
```

Edite `.env` com:
- `VITE_SUPABASE_URL` - URL do seu projeto Supabase
- `VITE_SUPABASE_ANON_KEY` - Chave anônima do Supabase

## 3. Configurar Credenciais do Google

### Para Google OAuth (Client Secret)

1. Crie um projeto no [Google Cloud Console](https://console.cloud.google.com/)
2. Habilite a API Google Sheets
3. Crie uma credencial OAuth 2.0 (Desktop app)
4. Baixe o JSON e renomeie para `src/config/client_secret_YOUR_CLIENT_ID.apps.googleusercontent.com.json`

Ou use o arquivo de exemplo como referência:

```bash
cp src/config/client_secret.example.json src/config/client_secret_YOUR_CLIENT_ID.apps.googleusercontent.com.json
```

### Para Google Service Account

1. No Google Cloud Console, crie uma Service Account
2. Gere uma chave privada (JSON)
3. Salve como `src/config/flamengo-tv-service-account.json`

Ou use o arquivo de exemplo:

```bash
cp src/config/service_account.example.json src/config/flamengo-tv-service-account.json
```

## 4. Executar o Projeto

```bash
npm run dev
```

O projeto estará disponível em `http://localhost:5173`

## 5. Build para Produção

```bash
npm run build
npm run preview
```

## Estrutura do Projeto

```
src/
├── components/       # Componentes React
├── contexts/        # Context API
├── lib/            # Utilitários e clientes (Supabase)
├── pages/          # Páginas da aplicação
├── types/          # Definições de tipos TypeScript
├── utils/          # Funções auxiliares
└── config/         # Configurações sensíveis (não commitar)

supabase/
├── migrations/     # Scripts de migração do banco de dados
└── functions/      # Edge Functions do Supabase
```

## Variáveis de Ambiente

As seguintes variáveis de ambiente são necessárias:

- `VITE_SUPABASE_URL` - URL do projeto Supabase
- `VITE_SUPABASE_ANON_KEY` - Chave anônima para cliente Supabase

## Notas Importantes

- **Nunca commit credenciais** - Os arquivos em `src/config/*.json` estão no `.gitignore`
- Use os arquivos `.example.json` como template
- O `.env` também está no `.gitignore` para proteção
