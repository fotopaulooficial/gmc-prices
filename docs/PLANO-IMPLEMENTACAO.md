# Plano de implementação — Fluxo de aprovação de preços

> Documento de handoff. Qualquer agente pode retomar o trabalho a partir do checklist em
> `docs/IMPLEMENTACAO-STATUS.md`.

## 1. Objetivo

Criar um fluxo persistente de aprovação de preços:

1. A tela de busca continua permitindo selecionar produtos e baixar relatórios imediatos.
2. A seleção pode ser enviada para aprovação e vira uma lista `PENDENTE` salva no Neon Postgres.
3. A lista pendente pode ser editada: preço sugerido por produto, remoção de itens, datas e promoção.
4. A lista pode ser aprovada, virando `APROVADA`; só então o arquivo oficial da Tray é liberado.
5. Uma lista aprovada pode ser reaberta, voltando para `PENDENTE`, incrementando a versão e mantendo o histórico.
6. Relatórios podem ser baixados a qualquer momento:
   - Modelo Tray (6 colunas atuais);
   - Relatório de preços detalhado;
   - Formatos CSV e XLSX.

## 2. Decisões fechadas

| Tema | Decisão |
|---|---|
| Hospedagem | Vercel |
| Banco | Postgres gerenciado no Neon |
| Driver | `pg` com `Pool`, connection string pooled do Neon |
| Modelo oficial | 6 colunas atuais (`TRAY_HEADERS`) |
| Edição | Por produto Tray agrupado; variações apenas como detalhe |
| Reabertura | Permitida, com histórico de versões e eventos |
| Download imediato | Mantido para relatórios, separado do arquivo oficial |
| Relatórios | Tipo Tray + tipo detalhado, ambos em CSV e XLSX |
| Porcentagens na aprovação | Diferença para o mercado e Desconto |
| Autenticação | Basic Auth atual; sem papéis por usuário |

Restrições:

- Não trocar para SQLite.
- Não alterar o formato oficial de 6 colunas.
- Não remover o download imediato de relatórios.
- Não permitir download oficial sem status `APROVADA`.
- Não apagar o histórico ao reabrir uma lista.

## 3. Arquitetura

```text
Vercel / Next.js
├── Server Components
│   ├── /                 → busca preços no Merchant
│   ├── /aprovacoes       → lista aprovações do Neon
│   └── /aprovacoes/[id]  → detalhe da aprovação
│
├── Route Handlers
│   ├── /api/aprovacoes...
│   ├── /api/relatorios
│   └── /api/precos.csv|xlsx (compatibilidade)
│
└── lib/
    ├── db.ts                 → Pool do Postgres
    ├── aprovacoes.ts         → domínio, cálculo e validação
    ├── aprovacoes-store.ts   → SQL e transações
    ├── relatorios.ts         → CSV/XLSX de relatórios
    ├── tray.ts               → modelo oficial
    └── tray-xlsx.ts          → XLSX oficial
```

Diretrizes:

- `pg` + `Pool` global para transações.
- `DATABASE_URL` pooled do Neon (`-pooler` no host).
- Route handlers de banco e XLSX com `runtime = "nodejs"`.
- Páginas que leem banco com `dynamic = "force-dynamic"`.
- Nunca consultar banco em build time.
- SQL sempre parametrizado.
- `NUMERIC` do Postgres chega como string: converter nos mappers.
- `DATE` normalizar para `YYYY-MM-DD`.
- `TIMESTAMPTZ` serializar como ISO string.

## 4. Banco de dados

O schema está em `db/schema.sql`. Tabelas:

- `listas_aprovacao`
- `itens_lista`
- `ofertas_lista`
- `eventos_lista`
- `versoes_lista`

Semântica de versão:

- Criação: `versao = 1`, status `PENDENTE`.
- Aprovação: snapshot em `versoes_lista`, status `APROVADA`.
- Reabertura: status `PENDENTE`, `versao + 1`, limpa aprovação atual.
- Nova aprovação: snapshot da nova versão.

## 5. Regras de negócio

### Criação

- Servidor busca preços no Merchant; nunca confia em preços do navegador.
- Desconto limitado entre 0% e 99%.
- Preço sugerido = referência × (1 − desconto/100).
- “Não aumentar” mantém o preço atual quando ele já é menor.
- Promoção só quando `precoSugerido < precoAtual`.
- Variações agrupadas pelo produto pai.
- Máximo de 5000 ofertas por lista.
- Salvar snapshot de preços e ofertas.

### Linha agrupada

- `precoAtual` = menor preço atual entre as ofertas.
- `precoSugeridoOriginal` = menor preço sugerido entre as ofertas.
- `precoReferencia` = referência da oferta que gerou o menor preço sugerido.
- `descontoPct = (1 − precoSugerido / precoReferencia) × 100`.
- `diferencaPct = (precoAtual − precoReferencia) / precoReferencia × 100`.
- Ofertas individuais em `ofertas_lista`.

### Edição (`PENDENTE`)

Permitido:

- alterar `precoSugerido`;
- remover itens;
- alterar `aplicarPromocao`, datas e observação;
- restaurar o preço sugerido original.

Não permitido:

- alterar preço atual ou referência;
- editar lista `APROVADA` ou `CANCELADA`;
- remover o último item.

Ao salvar:

- validar preço > 0 e no máximo 2 casas;
- recalcular `descontoPct`;
- recalcular `promocao` e `precoPromocao`;
- marcar `editado_manualmente`;
- atualizar totais e `atualizado_em`;
- registrar `EDICAO`;
- controlar concorrência por `revisao`.

### Aprovação

- status `PENDENTE`;
- pelo menos 1 item;
- preços válidos;
- datas válidas se houver promoção;
- snapshot em `versoes_lista`;
- status `APROVADA`;
- preencher `aprovado_em`/`aprovado_por`;
- evento `APROVACAO`.

### Reabertura

- somente `APROVADA`;
- status `PENDENTE`;
- `versao + 1`;
- limpar aprovação atual;
- preencher `reaberto_em`/`reaberto_por`;
- evento `REABERTURA`;
- bloquear download oficial até nova aprovação.

### Download oficial

- somente `APROVADA`;
- usar dados salvos, nunca preços atuais do Merchant;
- gerar com `buildTrayCsv` e `buildTrayXlsx`;
- evento `DOWNLOAD`;
- se não aprovada, HTTP 409.

### Cancelamento

- somente `PENDENTE`;
- status `CANCELADA`;
- preencher `cancelado_em`/`cancelado_por`;
- evento `CANCELAMENTO`.

## 6. APIs

| Método | Rota | Função |
|---|---|---|
| POST | `/api/aprovacoes` | Cria lista `PENDENTE` |
| GET | `/api/aprovacoes?status=PENDENTE` | Lista resumos |
| GET | `/api/aprovacoes/[id]` | Detalhe |
| PATCH | `/api/aprovacoes/[id]` | Edita lista `PENDENTE` |
| POST | `/api/aprovacoes/[id]/aprovar` | Aprova |
| POST | `/api/aprovacoes/[id]/reabrir` | Reabre aprovada |
| POST | `/api/aprovacoes/[id]/cancelar` | Cancela pendente |
| GET | `/api/aprovacoes/[id]/export?formato=csv\|xlsx` | Arquivo oficial |
| GET | `/api/aprovacoes/[id]/relatorio?tipo=tray\|precos&formato=csv\|xlsx` | Relatório da lista |
| GET | `/api/aprovacoes/[id]/versoes` | Histórico |
| POST | `/api/relatorios` | Relatório imediato da busca |

Contratos detalhados estão implementados nos tipos de `lib/aprovacoes.ts`.

## 7. Telas

### `/`

- Link “Aprovações” com contador de pendentes.
- Barra de seleção:
  - “Baixar relatório”;
  - “Enviar para aprovação”.
- Diálogo de relatório: tipo Tray ou preços detalhados; CSV ou XLSX.
- Envio para aprovação mostra código e link para a lista.
- Download imediato continua disponível.

### `/aprovacoes`

- Filtros por status.
- Código, status, versão, data, itens, variações, totais, promoções.
- Estado vazio com link para busca.

### `/aprovacoes/[id]`

- Cabeçalho com código, status, versão, política, totais e datas.
- Tabela:
  - Produto;
  - Preço atual;
  - Preço de referência;
  - Diferença para o mercado;
  - Preço sugerido (editável em `PENDENTE`);
  - Desconto;
  - Promoção/datas;
  - Ofertas/variações (expansão);
  - Ações.
- Status:
  - `PENDENTE`: salvar, aprovar, cancelar, baixar relatório.
  - `APROVADA`: baixar arquivo Tray, baixar relatório, reabrir.
  - `CANCELADA`: somente leitura e relatório.
- Busca e paginação.
- Aviso de alterações não salvas.
- Confirmação de aprovação e reabertura.
- Histórico de versões.

## 8. Exportações

### Arquivo oficial

- Somente lista `APROVADA`.
- 6 colunas de `TRAY_HEADERS`.
- E/F conforme regra de promoção.
- `modelo-tray-AAAA-MM-DD-<codigo>.csv|xlsx`.

### Relatório Tray

- Mesmo layout de 6 colunas.
- Disponível na busca e em qualquer status da lista.
- `relatorio-tray-...`.

### Relatório de preços

Colunas:

1. Código da lista
2. Status
3. Versão
4. Código do produto (ID Tray)
5. Nome do produto
6. Marca
7. ID(s) Google
8. Preço atual
9. Preço de referência
10. Diferença para o mercado (%)
11. Preço sugerido
12. Desconto (%)
13. Promoção
14. Data inicial promoção
15. Data final promoção
16. Variações agrupadas

- CSV com `;`, BOM UTF-8, preços com vírgula.
- XLSX numérico com formatos.

## 9. Arquivos

Novos:

- `db/schema.sql`
- `scripts/migrate.mjs`
- `lib/db.ts`
- `lib/aprovacoes.ts`
- `lib/aprovacoes-store.ts`
- `lib/relatorios.ts`
- `lib/download.ts`
- `lib/auth.ts`
- `app/api/aprovacoes/route.ts`
- `app/api/aprovacoes/[id]/route.ts`
- `app/api/aprovacoes/[id]/aprovar/route.ts`
- `app/api/aprovacoes/[id]/reabrir/route.ts`
- `app/api/aprovacoes/[id]/cancelar/route.ts`
- `app/api/aprovacoes/[id]/export/route.ts`
- `app/api/aprovacoes/[id]/relatorio/route.ts`
- `app/api/aprovacoes/[id]/versoes/route.ts`
- `app/api/relatorios/route.ts`
- `app/aprovacoes/page.tsx`
- `app/aprovacoes/[id]/page.tsx`
- `app/aprovacoes/[id]/aprovacao-detalhe.tsx`
- `app/components/topbar.tsx`
- `app/components/report-dialog.tsx`
- `app/precos.module.css` (estilos compartilhados, incluindo aprovações)

Alterados:

- `app/precos-app.tsx`
- `app/page.tsx`
- `app/precos.module.css`
- `lib/tray.ts`
- `lib/tray-export.ts`
- `lib/merchant.ts`
- `README.md`
- `MANUAL.md`
- `package.json`

## 10. Riscos

- Refatoração do agrupamento quebrar exportações antigas.
- `NUMERIC` como string do Postgres.
- Fuso horário em datas.
- Query em build na Vercel.
- Conexões no serverless.
- Edição concorrente.
- Listas com 5000 itens.
- Download oficial sem aprovação.
- Confusão entre relatório e arquivo oficial.
- Perda de histórico ao reabrir.

## 11. Definition of Done

- Lista criada, persistida e recuperada.
- Editável enquanto pendente.
- Aprovável.
- Arquivo oficial só após aprovação.
- Reabertura com histórico.
- Dois relatórios em CSV e XLSX.
- Build e typecheck passando.
- Documentação atualizada.

## 12. Como retomar

1. Ler este documento e `docs/IMPLEMENTACAO-STATUS.md`.
2. Verificar `git status` e a branch atual.
3. Rodar `npm install`, `npx tsc --noEmit`, `npm run build`.
4. Continuar pela primeira fase incompleta no status.
5. Não alterar as decisões fechadas sem autorização.
6. Atualizar o checklist após cada fase.
