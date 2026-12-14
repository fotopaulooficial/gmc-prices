# Configurar o banco (Neon) e colocar o fluxo no ar

Este é o único passo que falta para o fluxo de aprovação funcionar de verdade.
O código já está pronto; sem `DATABASE_URL`, a busca continua funcionando, mas
as telas de aprovação mostram aviso de banco não configurado.

## 1. Criar o projeto no Neon

1. Acesse <https://neon.tech> e crie uma conta (GitHub/Google ou e-mail).
2. Crie um **Project**.
   - Nome sugerido: `merchant-precos`.
   - Região: a mais próxima dos usuários/Vercel. Se houver opção no Brasil,
     use-a; caso contrário, `us-east-1` costuma ser uma boa escolha para a
     Vercel.
   - O banco padrão (`neondb`) já é criado.
3. O plano gratuito é suficiente para testar e para o volume deste sistema.

## 2. Copiar as duas connection strings

No painel do projeto, clique em **Connect** (ou **Dashboard → Connection
string**).

Você vai precisar de duas URLs:

| Variável | Tipo | Onde usar |
|---|---|---|
| `DATABASE_URL` | **Pooled** (host com `-pooler`) | Aplicação em execução |
| `DATABASE_URL_UNPOOLED` | **Direta** (sem `-pooler`) | Migrações/DDL |

A URL tem este formato:

```text
postgresql://usuario:senha@ep-xxxx-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require
```

- A pooled contém `-pooler` no host.
- A direta é a mesma URL sem `-pooler`.
- Não é necessário criar tabelas manualmente: o schema faz isso.

## 3. Configurar o `.env.local`

Na raiz do projeto, abra o `.env.local` e adicione:

```env
DATABASE_URL=postgresql://usuario:senha@ep-xxxx-pooler.regiao.aws.neon.tech/neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://usuario:senha@ep-xxxx.regiao.aws.neon.tech/neondb?sslmode=require
```

Mantenha as variáveis que já existem (`MERCHANT_ID`,
`GOOGLE_SERVICE_ACCOUNT_JSON`, `BASIC_AUTH_USER`, `BASIC_AUTH_PASS`).

> Segurança: não cole a connection string em chat, issue ou commit. O
> `.env.local` já está no `.gitignore`. Se a senha vazar, rotacione no Neon.

## 4. Aplicar o schema

Na raiz do projeto:

```bash
npm run db:migrate
```

Saída esperada:

```text
Aplicando schema em ep-xxxx.regiao.aws.neon.tech/neondb
Schema aplicado com sucesso.
Tabelas no schema public: eventos_lista, itens_lista, listas_aprovacao, ofertas_lista, versoes_lista
Valide a conexão da aplicação com: npm run db:check
```

## 5. Validar o banco

```bash
npm run db:check
```

Saída esperada:

```text
Conectado em ep-xxxx-pooler.regiao.aws.neon.tech/neondb
Banco: neondb
Usuário: ...
Versão: PostgreSQL ...
Tabelas do fluxo de aprovação:
- listas_aprovacao: 0 registro(s)
- itens_lista: 0 registro(s)
- ofertas_lista: 0 registro(s)
- eventos_lista: 0 registro(s)
- versoes_lista: 0 registro(s)

Banco pronto para uso.
```

Se aparecer “Tabelas ausentes”, rode `npm run db:migrate` novamente.

## 6. Testar o fluxo completo

```bash
npm run dev
```

Abra <http://localhost:3000> e faça o teste:

1. Selecione alguns produtos com referência.
2. Clique em **Enviar para aprovação** e confirme.
3. Abra o link da lista criada (ou acesse **Aprovações** no topo).
4. Edite um preço sugerido, remova um item e salve.
5. Clique em **Aprovar lista**.
6. Baixe o **XLSX** e o **CSV** oficiais e confira as 6 colunas.
7. Clique em **Reabrir para revisão** e confira o histórico de versões/eventos.
8. Rode `npm run db:check` para ver os registros no banco.

Também vale testar:

- tentar baixar o arquivo oficial antes de aprovar (deve retornar 409);
- baixar o **relatório** em uma lista pendente (deve funcionar);
- cancelar uma lista pendente.

### Teste automatizado

Com o servidor de produção rodando (`npm run build` + `npm start`), execute em
outro terminal:

```bash
npm run smoke
```

O script usa as variáveis do `.env.local`, cria listas reais no banco, valida
criação, bloqueio em `PENDENTE`, edição, remoção de item, aprovação, download
CSV/XLSX, promoção, reabertura, reaprovação e versões. No fim, remove as listas
de teste do banco.

Para apontar para outra porta:

```bash
$env:SMOKE_BASE_URL="http://localhost:3100"; npm run smoke   # PowerShell
```

## 7. Configurar a Vercel

No projeto da Vercel, em **Settings → Environment Variables**, cadastre para
Production, Preview e Development:

```text
DATABASE_URL
DATABASE_URL_UNPOOLED   (opcional, mas recomendado)
MERCHANT_ID
GOOGLE_SERVICE_ACCOUNT_JSON
BASIC_AUTH_USER
BASIC_AUTH_PASS
```

Importante:

- Na Vercel, use `GOOGLE_SERVICE_ACCOUNT_JSON` com o JSON em uma linha.
  `GOOGLE_APPLICATION_CREDENTIALS` aponta para um arquivo local e não funciona
  no deploy.
- Não rode migração no build da Vercel. Rode `npm run db:migrate` da sua máquina
  apontando para o Neon.
- Depois de cadastrar/alterar variáveis, faça um novo **Deploy** (Redeploy). A
  Vercel não reinicia o deployment antigo com as variáveis novas.
- A integração **Neon + Vercel** pode criar/injetar as variáveis automaticamente;
  nesse caso, confira apenas se `DATABASE_URL` recebeu a URL pooled. O sistema
  também aceita os nomes `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING` como
  fallback, mas o recomendado é cadastrar `DATABASE_URL` explicitamente.

## 8. Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| `Banco de dados não configurado` (503) | `DATABASE_URL` ausente | Adicionar no `.env.local`/Vercel e reiniciar |
| `schema do banco não aplicado` (`42P01`) | Migração não rodada | `npm run db:migrate` |
| `password authentication failed` (`28P01`) | Senha/URL errada | Copiar novamente a connection string |
| `database ... does not exist` (`3D000`) | Banco errado na URL | Usar `neondb` ou criar o banco |
| `ENOTFOUND` | Host errado ou projeto Neon pausado | Conferir a URL e acordar o projeto no Neon |
| Aprovações não carregam, busca funciona | Problema só no banco | Rodar `npm run db:check` |
| Erro de SSL | URL sem `?sslmode=require` | Copiar a URL completa do Neon |

## 9. Checklist final

- [x] Projeto criado no Neon.
- [x] `DATABASE_URL` pooled no `.env.local`.
- [x] `DATABASE_URL_UNPOOLED` no `.env.local` (opcional).
- [x] `npm run db:migrate` executado com sucesso.
- [x] `npm run db:check` mostra as 5 tabelas.
- [x] Fluxo criar → editar → aprovar → baixar → reabrir testado.
- [ ] Variáveis cadastradas na Vercel.
- [ ] Deploy refeito na Vercel.
- [ ] Fluxo testado também no domínio da Vercel.
