# Manual — merchant-precos

Sistema para consultar preços do **Google Merchant Center** e gerar arquivos de atualização de preços/promoções no formato da **Tray** (CSV e XLSX).

---

## 1. Visão geral

O aplicativo busca os preços cadastrados no Google Merchant, exibe uma tabela de produtos com filtros e ordenação, permite selecionar itens, calcular um preço sugerido com desconto percentual e exportar o resultado em:

- **CSV** — `/api/precos.csv`
- **XLSX** — `/api/precos.xlsx`

Ambos seguem o modelo de importação da Tray com 6 colunas:

| Coluna | Descrição |
|---|---|
| Código do produto (ID) | ID do produto na Tray |
| Nome do produto | Nome do produto |
| Data inicial promoção | Início da promoção (yyyy-mm-dd) |
| Data final promoção | Término da promoção (yyyy-mm-dd) |
| Preço com promoção | Preço promocional (vazio se não houver promoção) |
| Preço de venda em reais | Preço sugerido (ou preço atual sem promoção) |

---

## 2. Estrutura do projeto

```
merchant-precos/
├── app/
│   ├── layout.tsx                # Layout raiz da aplicação Next.js
│   ├── page.tsx                  # Página server (busca preços e renderiza PrecosApp)
│   ├── precos-app.tsx            # Componente cliente (tabela, filtros, seleção, exportação)
│   ├── precos.module.css         # Estilos da interface
│   ├── csv-template/
│   │   └── modelo.xlsx           # Modelo de planilha da Tray
│   └── api/
│       ├── precos.csv/route.ts   # API de exportação CSV
│       └── precos.xlsx/route.ts  # API de exportação XLSX
├── lib/
│   ├── merchant.ts               # Busca de preços no Google Merchant Center
│   ├── tray.ts                   # Regras de negócio (desconto, preço sugerido, linhas Tray, CSV)
│   ├── tray-export.ts            # Validação de seleção, nome do arquivo, tratamento de erros
│   └── tray-xlsx.ts              # Geração da planilha XLSX
├── middleware.ts                 # Middleware do Next.js
├── next.config.mjs               # Configuração do Next.js
├── tsconfig.json                 # Configuração TypeScript
├── package.json                  # Dependências e scripts
├── .env.local                    # Variáveis de ambiente (não versionado)
├── .gitignore                    # Arquivos ignorados pelo Git
├── MANUAL.md                     # Este manual
└── README.md                     # README do projeto
```

---

## 3. Requisitos

- Node.js 18+
- npm, yarn ou pnpm
- Conta no Google Merchant Center com credenciais de API configuradas

---

## 4. Instalação

```bash
# Instale as dependências
npm install

# Copie o exemplo de variáveis de ambiente (se existir) e preencha com seus dados
# Ex.: cp .env.example .env.local

# Rode em modo de desenvolvimento
npm run dev

# Build para produção
npm run build

# Inicie o servidor de produção
npm start
```

O aplicativo estará disponível em `http://localhost:3000` por padrão.

---

## 5. Variáveis de ambiente

Configure o arquivo `.env.local` na raiz do projeto. Exemplo:

```env
# Credenciais do Google Merchant Center
GOOGLE_CLIENT_ID=seu_client_id
GOOGLE_CLIENT_SECRET=seu_client_secret
GOOGLE_REFRESH_TOKEN=seu_refresh_token
GOOGLE_MERCHANT_ID=seu_merchant_id

# Outras configurações (opcionais)
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Os valores reais devem ser obtidos no console do Google Cloud e no Merchant Center. Nunca commite o `.env.local`.

---

## 6. Como usar

### 6.1 Carregar preços

Acesse a página inicial. Os preços são carregados automaticamente do Google Merchant Center. Para forçar a atualização dos dados, adicione `?atualizar=1` à URL ou use o botão de atualizar na interface.

### 6.2 Filtrar produtos

Na tabela você pode:

- **Buscar** — digite texto para filtrar por nome ou código do produto.
- **Marca** — filtre por uma marca específica.
- **Filtro** — `todos`, `ativos` ou `promoção`.
- **Ordem** — ordene por `maior` ou `menor` preço/desconto.

### 6.3 Selecionar produtos

Marque os produtos que deseja incluir na exportação. Somente produtos com `referencia` válida (maior que zero) são selecionáveis.

### 6.4 Configurar desconto e promoção

- **Desconto (%)** — percentual aplicado sobre o preço de referência para gerar o preço sugerido (padrão: 5%).
- **Não aumentar** — quando marcado, o preço sugerido nunca será superior ao preço atual.
- **Aplicar promoção** — quando marcado, o preço sugerido entra na coluna "Preço com promoção" e o preço original fica em "Preço de venda em reais".
- **Datas da promoção** — informe data inicial e final (formato yyyy-mm-dd) para a promoção.

### 6.5 Exportar

Escolha entre:

- **Exportar CSV** — gera `precos-<data>.csv`, útil para importação direta na Tray.
- **Exportar XLSX** — gera `precos-<data>.xlsx`, com formatação de colunas e valores monetários.

Os arquivos são gerados no servidor a partir dos dados do cache do Merchant, nunca confiando em preços enviados pelo navegador.

---

## 7. Regras de negócio

### Preço sugerido

```
preço sugerido = preço de referência × (1 - desconto / 100)
```

O resultado é arredondado para centavos.

### Limite de desconto

O percentual de desconto é limitado entre 0% e 99%.

### Seleção

- Mínimo: 1 produto.
- Máximo: 5000 produtos por exportação.

### Exportação Tray

| Situação | Preço com promoção | Preço de venda em reais |
|---|---|---|
| Sem promoção | vazio | preço sugerido |
| Com promoção | preço sugerido | preço atual (referência do Google) |

Datas são gravadas como número de série do Excel (sem deslocamento de fuso horário).

---

## 8. APIs

### POST /api/precos.csv

Recebe JSON com `{ ids, descontoPct, naoAumentar, aplicarPromocao, dataPromocaoInicio, dataPromocaoFim }` e retorna um arquivo CSV para download.

### POST /api/precos.xlsx

Mesmo corpo da requisição, retorna um arquivo XLSX formatado.

Respostas de erro incluem status HTTP e mensagem descritiva no corpo.

---

## 9. Limitações conhecidas

- Máximo de 5000 produtos por exportação (limite da API/seleção).
- Requer credenciais válidas do Google Merchant Center.
- Os preços vêm do cache do Merchant; pode haver pequeno atraso na reflexão de alterações recentes no Google.

---

## 10. Scripts (package.json)

Consulte o arquivo `package.json` para os scripts exatos (`dev`, `build`, `start`, `lint`, etc.).

---

## 11. Suporte

Para problemas com credenciais do Google, verifique o `.env.local` e as permissões da conta no Merchant Center. Para problemas de exportação, confira se a seleção está entre 1 e 5000 produtos.
