# Status da implementação

Atualizado em: 2026-12-14

Branch: `feat/aprovacao-precos`

## Fase 0 — Preparação

- [x] Criar branch `feat/aprovacao-precos`.
- [x] Criar projeto no Neon e obter `DATABASE_URL` pooled.
- [x] Configurar `DATABASE_URL` em `.env.local`.
- [ ] Configurar `DATABASE_URL` na Vercel.
- [x] Instalar `pg`.
- [x] Instalar `@types/pg`.
- [x] Criar `db/schema.sql`.
- [x] Criar `scripts/migrate.mjs`.
- [x] Adicionar scripts `db:migrate` e `typecheck` no `package.json`.
- [x] Adicionar script `db:check` para validar conexão e tabelas.
- [x] Documentar configuração do Neon em `docs/CONFIGURAR-BANCO.md`.
- [x] Aplicar schema no Neon.
- [x] Validar conexão com `SELECT 1` (`npm run db:check`).

## Fase 1 — Domínio

- [x] Criar `lib/db.ts`.
- [x] Criar `lib/aprovacoes.ts`.
- [x] Refatorar `lib/tray.ts` para agrupamento compartilhado (`groupRows`).
- [x] Refatorar `lib/tray-export.ts` para `resolveSelection`.
- [x] Expor `capturedAt` em `lib/merchant.ts` (`getPrecosSnapshot`).
- [x] Criar `lib/auth.ts`.
- [x] Criar `lib/api.ts`, `lib/format.ts` e `lib/download.ts`.
- [x] Criar `lib/relatorios.ts`.

## Fase 2 — Persistência

- [x] `lib/aprovacoes-store.ts`.
- [x] `createApproval`.
- [x] `listApprovals`.
- [x] `getApproval`.
- [x] `updateApproval`.
- [x] `approveApproval`.
- [x] `reopenApproval`.
- [x] `cancelApproval`.
- [x] `getApprovalCounts`.
- [x] `listVersions`.
- [x] `logEvent`.
- [x] `logDownload`.
- [x] Controle de concorrência por `revisao`.
- [x] Normalização de `NUMERIC`, `DATE` e `TIMESTAMPTZ`.

## Fase 3 — APIs

- [x] `POST /api/aprovacoes`.
- [x] `GET /api/aprovacoes`.
- [x] `GET /api/aprovacoes/[id]`.
- [x] `PATCH /api/aprovacoes/[id]`.
- [x] `POST /api/aprovacoes/[id]/aprovar`.
- [x] `POST /api/aprovacoes/[id]/reabrir`.
- [x] `POST /api/aprovacoes/[id]/cancelar`.
- [x] `GET /api/aprovacoes/[id]/export`.
- [x] `GET /api/aprovacoes/[id]/relatorio`.
- [x] `GET /api/aprovacoes/[id]/versoes`.
- [x] `POST /api/relatorios`.
- [x] Mensagens de erro para banco ausente (`503`) e schema não aplicado (`42P01`).

## Fase 4 — Interface de aprovações

- [x] `/aprovacoes`.
- [x] `/aprovacoes/[id]`.
- [x] Tabela, paginação, busca e edição.
- [x] Badges de status.
- [x] Resumo de totais.
- [x] Expansão de ofertas.
- [x] Salvar, aprovar, reabrir e cancelar.
- [x] Downloads oficiais e relatórios.
- [x] Histórico de versões.
- [x] Confirmações e erros.

## Fase 5 — Integração com a busca

- [x] Link “Aprovações” e contador (`app/components/topbar.tsx`).
- [x] “Enviar para aprovação”.
- [x] Diálogo de relatórios.
- [x] Modal e mensagens.
- [x] Limpar seleção após criar.
- [x] Tela funciona sem banco.

## Fase 6 — Documentação e validação

- [x] README.
- [x] MANUAL.
- [x] `.env.example`.
- [x] `npm run typecheck`.
- [x] `npm run build`.
- [x] Checklist manual com banco real (`npm run smoke`).
- [ ] Configuração do Neon e da Vercel.
- [ ] Revisão final.

## Observações de retomada

- Banco Neon criado, schema aplicado e fluxo validado ponta a ponta com
  `npm run smoke` (criar, editar, aprovar, exportar, reabrir, promover).
- Falta apenas configurar as variáveis na Vercel e publicar o deploy.
- Sem `DATABASE_URL`, a busca funciona e as telas de aprovação mostram aviso.
- O schema deve ser aplicado com `npm run db:migrate` antes de testar.
- O arquivo oficial só é liberado para listas `APROVADA`; qualquer outro status
  retorna HTTP 409.
- A reabertura volta para `PENDENTE`, incrementa `versao` e preserva o snapshot
  em `versoes_lista`.
- O plano original está em `docs/PLANO-IMPLEMENTACAO.md`.
