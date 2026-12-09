# Preços x Mercado (Next.js + Merchant API)

Página que lista seus produtos com o preço de referência do mercado
(`price_competitiveness_product_view`, Merchant API), com filtros, ordenação e
exportação no modelo de importação da Tray.

## Exportar preços para a Tray

1. Defina o **desconto sobre a referência** (o preço sugerido é
   `referência − desconto`).
2. Opcionalmente, marque **Aplicar como promoção** e informe as datas
   inicial/final: nesse caso o preço original do Google é mantido na coluna de
   venda e o preço sugerido vai na coluna de promoção.
3. Filtre e marque os produtos que deseja atualizar.
4. Clique em **Aprovar seleção**, confira o resumo e gere o arquivo.
5. Importe o arquivo na Tray em **Produtos → Importar produtos do Excel**,
   usando o modelo `modelo.xlsx`.

O botão principal gera um **CSV** com as 6 colunas do modelo
`app/csv-template/modelo.xlsx`, na ordem definida pelo usuário: **Código do
produto (ID), Nome do produto, Data inicial promoção, Data final promoção,
Preço com promoção, Preço de venda em reais**. Como o importador da Tray aceita
Excel (XLS/XLSX), a aprovação também oferece o download da mesma planilha em
**.xlsx**.

Observações do arquivo gerado:

- A identificação dos produtos é feita pelo **Código do produto (ID)**; a
  coluna **Referência (código fornecedor)** não é exportada.
- Sem promoção, a coluna **Preço de venda em reais** (F) recebe o preço
  sugerido e a coluna **Preço com promoção** (E) fica vazia.
- Com **Aplicar como promoção** marcado (e as datas inicial/final informadas),
  a coluna **Preço de venda em reais** (F) mantém o **preço original do Google
  Merchant** e a coluna **Preço com promoção** (E) recebe o **preço sugerido**.
  A promoção só é gravada nos produtos em que o preço sugerido é menor que o
  preço atual; nos demais, o preço sugerido vai em F e E fica vazia.
- Ofertas de variação (`pt~BR~667-365`) são agrupadas pelo código do produto
  pai (`667`). Quando mais de uma variação do mesmo produto é selecionada, vale
  o menor preço sugerido do grupo.
- A opção **Não aumentar preços** (ativa por padrão) mantém o preço atual
  quando ele já está abaixo do valor sugerido.

## Pré-requisitos
- Node.js 18.18+ (recomendado 20+)
- Projeto Google Cloud já registrado no Merchant Center (`registerGcp`, já feito)
- **Conta de serviço** com chave JSON, adicionada como usuária no Merchant Center
  (Configurações → Pessoas e acesso) com permissão para ver relatórios

## Criar a conta de serviço
1. Console → APIs e serviços → Credenciais → Criar credenciais → Conta de serviço.
2. Abra a conta criada → aba Chaves → Adicionar chave → JSON. Guarde o arquivo.
3. No Merchant Center, adicione o e-mail da conta de serviço
   (`nome@oticas-foto-paulo.iam.gserviceaccount.com`) como usuário.

## Rodar
```bash
npm install
cp .env.example .env.local
# edite .env.local e preencha GOOGLE_SERVICE_ACCOUNT_JSON
npm run dev
```
Abra http://localhost:3000.

`GOOGLE_SERVICE_ACCOUNT_JSON` deve ser o conteúdo do JSON em UMA linha. Atalho:
```bash
# Linux/macOS
node -e "console.log(JSON.stringify(require('./sa-key.json')))"
```
Alternativa: defina `GOOGLE_APPLICATION_CREDENTIALS=C:\caminho\sa-key.json`.

## Publicar
- Defina `BASIC_AUTH_USER` e `BASIC_AUTH_PASS` para proteger a página (ela mostra seus preços).
- Na Vercel/Render/etc., cadastre as mesmas variáveis do `.env.example`.
- Nunca suba a chave JSON para o Git.

## Observações
- Só aparecem produtos que têm preço de referência no relatório.
- Dados em cache por 10 minutos; "Atualizar dados" força nova consulta.
- Se der 401/403: confira se a conta de serviço está no Merchant Center e se o
  registro do projeto (`registerGcp`) foi feito.
