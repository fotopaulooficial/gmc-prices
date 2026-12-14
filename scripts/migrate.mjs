// Aplica o schema do banco no Neon/Postgres.
// Uso: node --env-file=.env.local scripts/migrate.mjs
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import pg from "pg";

const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = resolve(here, "../db/schema.sql");

// Migrações são mais seguras na conexão direta. A aplicação usa a pooled.
const connectionString =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL;

if (!connectionString) {
  console.error(
    "Defina DATABASE_URL (ou DATABASE_URL_UNPOOLED) no .env.local.",
  );
  process.exit(1);
}

function describeTarget(value) {
  try {
    const url = new URL(value);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return "(connection string inválida)";
  }
}

const sql = await readFile(schemaPath, "utf8");
const client = new pg.Client({
  connectionString,
  ssl: connectionString.includes("localhost")
    ? undefined
    : { rejectUnauthorized: false },
});

try {
  await client.connect();
  console.log(`Aplicando schema em ${describeTarget(connectionString)}`);

  await client.query("BEGIN");
  await client.query(sql);
  await client.query("COMMIT");

  const tables = await client.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  );
  const names = tables.rows.map((row) => row.table_name);

  console.log("Schema aplicado com sucesso.");
  console.log(`Tabelas no schema public: ${names.join(", ") || "(nenhuma)"}`);
  console.log("Valide a conexão da aplicação com: npm run db:check");
} catch (error) {
  try {
    await client.query("ROLLBACK");
  } catch {
    // A conexão pode ter sido encerrada durante o erro.
  }

  console.error("Falha ao aplicar o schema:", error.message);
  if (error.code === "28P01") {
    console.error("Usuário/senha inválidos na connection string.");
  } else if (error.code === "3D000") {
    console.error("O banco informado na connection string não existe.");
  } else if (error.code === "ENOTFOUND") {
    console.error("Host não encontrado. Confira a connection string do Neon.");
  }
  process.exitCode = 1;
} finally {
  await client.end();
}
