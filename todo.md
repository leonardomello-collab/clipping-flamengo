# Project TODO

- [x] Copiar arquivos do repositório GitHub
- [x] Configurar Supabase (URL e Anon Key)
- [x] Sincronizar notícias do BigQuery para Supabase
- [x] Migrar para web-db-user (backend real)
- [x] Resolver conflitos da migração (main.tsx, ManusDialog, package.json, vite.config)
- [x] Integrar rota de envio de emails no backend Express/tRPC
- [x] Corrigir autenticação (Demo Login funcional sem Supabase Auth)
- [x] Garantir que a aplicação funcione na pré-visualização do Manus
- [x] Testar envio de email na aplicação (enviado com sucesso para leonardo.mello@flamengo.com.br)
- [x] Tornar registro de histórico não-bloqueante (email envia mesmo se Supabase falhar)
- [x] Escrever testes vitest para rota de email (8 testes passando)
- [x] Salvar checkpoint final
- [x] Bug: Página fica em branco ao criar agendamento na aba Agendamento
- [x] Corrigir SchedulePage para usar localStorage (sem depender do Supabase)
- [x] Corrigir EmailGroupsPage para usar localStorage
- [x] Garantir que grupos criados apareçam no dropdown de agendamento
