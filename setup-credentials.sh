#!/bin/bash

# Script para configurar credenciais do Google
# Crie as credenciais no Google Cloud Console e salve os JSONs

set -e

echo "================================================"
echo "Setup de Credenciais - Clipping Flamengo"
echo "================================================"
echo ""

# 1. Configurar .env
echo "1. Configurando .env..."
if [ ! -f .env ]; then
    cp .env.example .env
    echo "   ✓ .env criado (edite com suas credenciais Supabase)"
else
    echo "   ✓ .env já existe"
fi

echo ""

# 2. Configurar Google OAuth Client Secret
echo "2. Configurando Google OAuth Client Secret..."
echo ""
echo "   Instruções:"
echo "   a) Acesse: https://console.cloud.google.com/apis/credentials"
echo "   b) Clique em 'Create Credentials' > 'OAuth 2.0 Client ID'"
echo "   c) Selecione 'Desktop application'"
echo "   d) Clique em download (ícone de download)"
echo "   e) Renomeie o arquivo para: client_secret_YOUR_CLIENT_ID.apps.googleusercontent.com.json"
echo "   f) Salve em: src/config/"
echo ""
read -p "   Pressione Enter quando estiver pronto..."

if ls src/config/client_secret_*.apps.googleusercontent.com.json 1> /dev/null 2>&1; then
    echo "   ✓ Arquivo de OAuth encontrado"
else
    echo "   ⚠ Nenhum arquivo de OAuth encontrado em src/config/"
    echo "   Continuando com o setup..."
fi

echo ""

# 3. Configurar Google Service Account
echo "3. Configurando Google Service Account..."
echo ""
echo "   Instruções:"
echo "   a) Acesse: https://console.cloud.google.com/iam-admin/serviceaccounts"
echo "   b) Clique em 'Create Service Account'"
echo "   c) Preencha o nome e clique em 'Create and Continue'"
echo "   d) Clique em 'Create Key' > JSON"
echo "   e) Salve como: src/config/flamengo-tv-service-account.json"
echo ""
read -p "   Pressione Enter quando estiver pronto..."

if [ -f src/config/flamengo-tv-service-account.json ]; then
    echo "   ✓ Service Account encontrado"
else
    echo "   ⚠ Service Account não encontrado em src/config/"
    echo "   Continuando com o setup..."
fi

echo ""
echo "================================================"
echo "Setup Concluído!"
echo "================================================"
echo ""
echo "Próximas etapas:"
echo "1. Edite .env com suas credenciais Supabase"
echo "2. Execute: npm install"
echo "3. Execute: npm run dev"
echo ""
