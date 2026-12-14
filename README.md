# Preços x Mercado (Next.js + Merchant API)

Página que lista seus produtos com o preço de referência do mercado
(`price_competitiveness_product_view`, Merchant API), com filtros, ordenação e
um fluxo de aprovação de preços antes da exportação para a Tray.

## Fluxo de preços

1. Defina o **desconto sobre a referência** (o preço sugerido é
   `referência − desconto`).
2. Opcionalmente, marque **Aplicar como promoção** e informe as datas
   inicial/final.
3. Filtre e marque os produtos que deseja atualizar.
4. Clique em **Enviar para aprovação**. A seleção é salva como uma lista
   `PENDENTE` no Postgres (Neon).
5. Na tela **Aprovações**, revise os produtos, ajuste preços, remova itens e
   aprove a lista.
6. Só depois de `APROVADA` o arquivo oficial da Tray fica disponível para
   download. Uma lista aprovada pode ser **reaberta para revisão**, voltando
   para `PENDENTE` e mantendo o histórico de versões.

O download imediato continua disponível na busca como **relatório**, sem alterar
o status de nenhuma lista.

## Download oficial

O arquivo oficial segue as 6 colunas do modelo usado pelo sistema (não as 7
colunas do `modelo.xlsx` físico): **Código do produto (ID), Nome do produto,
Data inicial promoção, Data final promoção, Preço com promoção, Preço de venda
em reais**.

- Identificação feita pelo **Código do produto (ID)**.
- Sem promoção, **Preço de venda em reais** recebe o preço sugerido e **Preço
  com promoção** fica vazio.
- Com promoção, **Preço de venda em reais** mantém o preço atual do Google e
  **Preço com promoção** recebe o preço sugerido. A promoção só é gravada
  quando o preço sugerido é menor que o preço atual.
- Variações (`pt~BR~667-365`) são agrupadas pelo produto pai (`667`); quando
  mais de uma variação é selecionada, vale o menor preço sugerido do grupo.
- **Não aumentar preços** (ativo por padrão) mantém o preço atual quando ele já
  está abaixo do valor sugerido.

## Relatórios

Disponíveis na busca (antes de salvar) e em qualquer status da lista:

- **Modelo Tray**: mesmas 6 colunas do arquivo oficial.
- **Preços detalhados**: código da lista, status, versão, produto Tray, nome,
  marca, IDs Google, preço atual, referência, diferença para o mercado (%),
  preço sugerido, desconto (%), promoção, datas e variações agrupadas.

Ambos em **CSV** (separador `;`, BOM UTF-8) e **XLSX**.

## Pré-requisitos

- Node.js 18.18+ (recomendado 20+)
- Projeto Google Cloud registrado no Merchant Center (`registerGcp`)
- Conta de serviço com chave JSON, adicionada como usuária no Merchant Center
  (Configurações → Pessoas e acesso) com permissão para ver relatórios
- Banco Postgres no **Neon** para o fluxo de aprovação
- Hospedagem prevista: **Vercel**

## Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha:

```env
MERCHANT_ID=seu_merchant_id
GOOGLE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
# ou, alternativamente:
# GOOGLE_APPLICATION_CREDENTIALS=C:\caminho\sa-key.json

DATABASE_URL=postgresql://usuario:senha@host-pooler.neon.tech/banco?sslmode=require

BASIC_AUTH_USER=usuario
BASIC_AUTH_PASS=senha
```

`GOOGLE_SERVICE_ACCOUNT_JSON` deve ser o conteúdo do JSON em uma linha:

```bash
node -e "console.log(JSON.stringify(require('./sa-key.json')))"
```

## Banco de dados

Passo a passo completo em [`docs/CONFIGURAR-BANCO.md`](docs/CONFIGURAR-BANCO.md).

1. Crie o projeto no Neon e copie a connection string **pooled**
   (`-pooler` no host). Opcionalmente copie também a **direta** para migrações.
2. Defina em `.env.local`:

```env
DATABASE_URL=postgresql://...-pooler.../neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://.../neondb?sslmode=require
```

3. Aplique o schema e valide:

```bash
npm run db:migrate
npm run db:check
```

O schema fica em `db/schema.sql` e cria as tabelas `listas_aprovacao`,
`itens_lista`, `ofertas_lista`, `eventos_lista` e `versoes_lista`.

## Rodar

```bash
npm install
npm run dev
```

Abra http://localhost:3000.

## Scripts

```bash
npm run dev        # desenvolvimento
npm run build      # build de produção
npm start          # servidor de produção
npm run typecheck  # tsc --noEmit
npm run db:migrate # aplica o schema no Neon
npm run db:check   # valida conexão e tabelas
npm run smoke      # teste ponta a ponta (servidor precisa estar rodando)
```

## Publicar na Vercel

- Cadastre as mesmas variáveis do `.env.local` no projeto da Vercel.
- Use a URL **pooled** do Neon em `DATABASE_URL`.
- As páginas que leem banco usam `force-dynamic` e as rotas de banco/XLSX usam
  `runtime = "nodejs"`, então nada é consultado em build time.
- Se `DATABASE_URL` não estiver configurada, a tela de busca continua
  funcionando; as telas de aprovação exibem um aviso de configuração.

## Observações

- Só aparecem produtos que têm preço de referência no relatório.
- Dados em cache por 10 minutos; "Atualizar dados" força nova consulta.
- Se der 401/403: confira se a conta de serviço está no Merchant Center e se o
  registro do projeto (`registerGcp`) foi feito.
- O Basic Auth atual é usado também para registrar quem criou, editou e aprovou
  cada lista (sem papéis ou permissões por usuário).
