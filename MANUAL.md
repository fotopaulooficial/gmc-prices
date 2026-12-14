# Manual — merchant-precos

Sistema para consultar preços do **Google Merchant Center**, revisar e aprovar
listas de preços e gerar arquivos no formato de importação da **Tray** (CSV e
XLSX).

---

## 1. Visão geral

O aplicativo busca os preços cadastrados no Google Merchant, exibe uma tabela
com filtros e ordenação e permite:

1. selecionar produtos e calcular um preço sugerido com desconto percentual;
2. baixar **relatórios imediatos** (modelo Tray ou preços detalhados) em CSV e
   XLSX, sem alterar nenhum status;
3. **enviar a seleção para aprovação**, criando uma lista `PENDENTE` salva no
   Postgres/Neon;
4. revisar e editar a lista pendente;
5. aprovar a lista e só então baixar o **arquivo oficial da Tray**;
6. reabrir uma lista aprovada para revisão, mantendo o histórico de versões.

O arquivo oficial segue o modelo de **6 colunas** usado pelo sistema:

| Coluna | Descrição |
|---|---|
| Código do produto (ID) | ID do produto na Tray |
| Nome do produto | Nome do produto |
| Data inicial promoção | Início da promoção (dd/mm/aaaa) |
| Data final promoção | Término da promoção (dd/mm/aaaa) |
| Preço com promoção | Preço promocional (vazio se não houver promoção) |
| Preço de venda em reais | Preço sugerido (ou preço atual quando há promoção) |

---

## 2. Estrutura do projeto

```
merchant-precos/
├── app/
│   ├── layout.tsx                     # Layout raiz
│   ├── page.tsx                       # Busca de preços (server component)
│   ├── precos-app.tsx                 # Tabela, filtros, seleção e relatórios
│   ├── precos.module.css              # Estilos compartilhados
│   ├── components/
│   │   ├── topbar.tsx                 # Topo com link para aprovações
│   │   └── report-dialog.tsx          # Diálogo de relatórios
│   ├── aprovacoes/
│   │   ├── page.tsx                   # Lista de aprovações
│   │   └── [id]/
│   │       ├── page.tsx               # Carrega o detalhe
│   │       └── aprovacao-detalhe.tsx  # Edição, aprovação e downloads
│   ├── csv-template/modelo.xlsx       # Modelo físico da Tray (referência)
│   └── api/
│       ├── precos.csv/route.ts        # Exportação compatível
│       ├── precos.xlsx/route.ts       # Exportação compatível
│       ├── relatorios/route.ts        # Relatórios imediatos da busca
│       └── aprovacoes/...             # CRUD, aprovação, exportação e relatórios
├── db/
│   └── schema.sql                     # Schema do Postgres
├── lib/
│   ├── merchant.ts                    # Busca no Google Merchant Center
│   ├── tray.ts                        # Regras, agrupamento e CSV oficial
│   ├── tray-export.ts                 # Validação da seleção e nomes de arquivo
│   ├── tray-xlsx.ts                   # XLSX oficial
│   ├── aprovacoes.ts                  # Domínio e cálculos da aprovação
│   ├── aprovacoes-store.ts            # SQL e transações
│   ├── relatorios.ts                  # CSV/XLSX dos relatórios
│   ├── db.ts                          # Pool do Postgres
│   ├── auth.ts                        # Usuário do Basic Auth
│   ├── api.ts                         # Respostas de erro da API
│   ├── download.ts                    # Download no navegador
│   └── format.ts                      # Formatação pt-BR
├── scripts/migrate.mjs                # Aplica o schema no Neon
├── middleware.ts                      # Basic Auth
├── package.json                       # Dependências e scripts
├── .env.example                       # Modelo de variáveis
├── .env.local                         # Variáveis reais (não versionado)
├── MANUAL.md                          # Este manual
└── README.md
```

---

## 3. Requisitos

- Node.js 18.18+ (recomendado 20+)
- Conta no Google Merchant Center com credenciais de API
- Projeto Postgres no Neon

---

## 4. Instalação

```bash
npm install
cp .env.example .env.local
# edite .env.local
npm run db:migrate
npm run dev
```

O aplicativo estará disponível em `http://localhost:3000`.

Para produção:

```bash
npm run typecheck
npm run build
npm start
```

---

## 5. Variáveis de ambiente

```env
# Google Merchant Center
MERCHANT_ID=seu_merchant_id
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
# ou:
# GOOGLE_APPLICATION_CREDENTIALS=C:\caminho\sa-key.json

# Neon Postgres (URL pooled, com -pooler no host)
DATABASE_URL=postgresql://usuario:senha@host-pooler.neon.tech/banco?sslmode=require
# URL direta, usada pelas migrações (opcional)
# DATABASE_URL_UNPOOLED=postgresql://usuario:senha@host.neon.tech/banco?sslmode=require

# Basic Auth
BASIC_AUTH_USER=usuario
BASIC_AUTH_PASS=senha
```

Nunca commite o `.env.local` nem a chave JSON.

---

## 6. Como usar

### 6.1 Carregar preços

Acesse a página inicial. Os preços são carregados automaticamente do Google
Merchant Center. Para forçar a atualização, use o botão **Atualizar dados** ou
adicione `?atualizar=1` à URL.

### 6.2 Filtrar e selecionar

- **Buscar** — filtra por nome ou código.
- **Marca** — filtra por marca.
- **Diferença para o mercado** — todos, só mais baratos ou só mais caros.
- **Ordenação** — mais caro ou mais barato primeiro.
- Somente produtos com referência válida (maior que zero) são selecionáveis.

### 6.3 Configurar desconto e promoção

- **Desconto (%)** — percentual aplicado sobre a referência (padrão: 5%).
- **Não aumentar preços** — o sugerido nunca fica acima do preço atual.
- **Aplicar como promoção** — exige data inicial e final; a promoção só é
  gravada quando o sugerido é menor que o preço atual.

### 6.4 Relatórios imediatos

Na barra de seleção, clique em **Baixar relatório**. Escolha:

- **Relatório de preços detalhado** — inclui preço atual, referência, diferença
  para o mercado, sugerido, desconto, promoção, datas e variações.
- **Modelo Tray (6 colunas)** — mesmo layout do arquivo oficial.

Formatos: **XLSX** ou **CSV**. O relatório não cria nem altera listas.

### 6.5 Enviar para aprovação

Clique em **Enviar para aprovação**, confira o resumo e confirme. A seleção é
salva como uma lista `PENDENTE` com código no formato `APV-AAAA-000001`.

A tela de preços mostra o código criado e um link para abrir a lista.

### 6.6 Revisar e aprovar

Em **Aprovações**:

- filtre por **Aguardando**, **Aprovadas**, **Canceladas** ou **Todas**;
- abra a lista para ver produto, preço atual, referência, diferença para o
  mercado, preço sugerido, desconto, promoção e variações agrupadas.

Enquanto a lista está `PENDENTE`, é possível:

- alterar o **preço sugerido** de cada produto;
- restaurar o preço sugerido original;
- remover produtos (mantendo ao menos um);
- ligar/desligar a promoção e alterar as datas;
- editar a observação;
- **Salvar alterações**, **Aprovar lista** ou **Cancelar**.

Depois de aprovada, a lista fica bloqueada para edição. Ainda é possível:

- baixar o **arquivo oficial** em XLSX ou CSV;
- baixar relatórios;
- **Reabrir para revisão**, voltando para `PENDENTE`, incrementando a versão e
  mantendo o histórico.

Listas canceladas ficam somente para consulta e relatórios.

### 6.7 Importar na Tray

Baixe o arquivo oficial da lista aprovada e importe na Tray em
**Produtos → Importar produtos do Excel**. Confirme no importador que a
identificação é feita pelo **Código do produto (ID)**.

---

## 7. Regras de negócio

### Preço sugerido

```
preço sugerido = preço de referência × (1 - desconto / 100)
```

Arredondado para centavos. O desconto é limitado entre 0% e 99%.

### Seleção

- Mínimo: 1 produto.
- Máximo: 5000 ofertas por exportação/lista.

### Agrupamento de variações

- Oferta `pt~BR~667-365` → produto Tray `667`.
- `precoAtual` do grupo = menor preço atual entre as ofertas.
- `precoSugerido` do grupo = menor preço sugerido.
- `precoReferencia` do grupo = referência da oferta que gerou o menor sugerido.
- `desconto (%) = (1 − sugerido / referência) × 100`.
- `diferença para o mercado (%) = (atual − referência) / referência × 100`.

### Exportação Tray

| Situação | Preço com promoção | Preço de venda em reais |
|---|---|---|
| Sem promoção | vazio | preço sugerido |
| Com promoção | preço sugerido | preço atual |

Datas são gravadas como `dd/mm/aaaa`; no XLSX são células de data com número de
série do Excel (sem deslocamento de fuso).

### Status da lista

| Status | Significado |
|---|---|
| `PENDENTE` | Aguardando revisão/aprovação; editável |
| `APROVADA` | Arquivo oficial liberado |
| `CANCELADA` | Somente consulta e relatórios |

Reabrir uma lista aprovada volta para `PENDENTE`, incrementa a versão e mantém o
snapshot aprovado anterior em `versoes_lista`.

### Concorrência

A edição e a aprovação usam um número de **revisão**. Se outra pessoa alterar a
lista antes de você salvar, o sistema pede para recarregar e tentar novamente.

---

## 8. APIs

### Relatórios imediatos da busca

`POST /api/relatorios`

```json
{
  "tipo": "tray",
  "formato": "xlsx",
  "ids": ["pt~BR~667"],
  "descontoPct": 5,
  "naoAumentar": true,
  "aplicarPromocao": false,
  "dataPromocaoInicio": null,
  "dataPromocaoFim": null
}
```

`tipo`: `tray` ou `precos`. `formato`: `csv` ou `xlsx`.

### Aprovações

| Método | Rota | Função |
|---|---|---|
| `POST` | `/api/aprovacoes` | Cria lista `PENDENTE` |
| `GET` | `/api/aprovacoes?status=PENDENTE` | Lista resumos |
| `GET` | `/api/aprovacoes/[id]` | Detalhe com itens, ofertas, eventos e versões |
| `PATCH` | `/api/aprovacoes/[id]` | Edita lista `PENDENTE` |
| `POST` | `/api/aprovacoes/[id]/aprovar` | Aprova (envia `{ revisao }`) |
| `POST` | `/api/aprovacoes/[id]/reabrir` | Reabre lista aprovada |
| `POST` | `/api/aprovacoes/[id]/cancelar` | Cancela lista pendente |
| `GET` | `/api/aprovacoes/[id]/export?formato=csv\|xlsx` | Arquivo oficial (só `APROVADA`) |
| `GET` | `/api/aprovacoes/[id]/relatorio?tipo=tray\|precos&formato=csv\|xlsx` | Relatório da lista |
| `GET` | `/api/aprovacoes/[id]/versoes` | Histórico de versões |

Tentar baixar o arquivo oficial de uma lista não aprovada retorna **HTTP 409**.

### Exportações compatíveis

`POST /api/precos.csv` e `POST /api/precos.xlsx` continuam aceitando o mesmo
corpo da seleção e gerando o modelo Tray de 6 colunas.

---

## 9. Banco de dados

Tabelas criadas por `db/schema.sql`:

- `listas_aprovacao` — cabeçalho, status, versão, revisão, política e auditoria.
- `itens_lista` — produto Tray agrupado e preços da lista.
- `ofertas_lista` — ofertas Google que compõem cada produto.
- `eventos_lista` — criação, edição, aprovação, reabertura, cancelamento e
  download.
- `versoes_lista` — snapshot JSON imutável de cada aprovação.

Aplicar/atualizar:

```bash
npm run db:migrate
npm run db:check
```

Guia completo: `docs/CONFIGURAR-BANCO.md`.

---

## 10. Limitações conhecidas

- Máximo de 5000 ofertas por lista/exportação.
- Requer credenciais válidas do Google Merchant Center.
- Os preços vêm do cache do Merchant; pode haver pequeno atraso.
- O download oficial nunca recalcula preços no Merchant: usa os valores salvos
  na lista aprovada.
- O Basic Auth identifica o usuário para auditoria, mas não implementa papéis
  ou permissões diferentes.

---

## 11. Scripts

```bash
npm run dev        # desenvolvimento
npm run build      # build de produção
npm start          # servidor de produção
npm run typecheck  # tsc --noEmit
npm run db:migrate # aplica o schema no Neon
npm run db:check   # valida conexão e tabelas
npm run smoke      # teste ponta a ponta (com `npm start` rodando)
```

---

## 12. Suporte

Para problemas com credenciais do Google, verifique `MERCHANT_ID`,
`GOOGLE_SERVICE_ACCOUNT_JSON` e as permissões da conta no Merchant Center.

Para problemas nas aprovações:

- confirme `DATABASE_URL` (URL pooled) no ambiente;
- rode `npm run db:migrate`;
- se a tela de busca funciona mas `/aprovacoes` mostra erro, o problema é de
  banco, não do Merchant.
