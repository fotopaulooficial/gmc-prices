// Diagnóstico do banco usado pelo fluxo de aprovação.
// Uso: node --env-file=.env.local scripts/db-check.mjs
import pg from "pg";

const connectionString =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL;

if (!connectionString) {
  console.error(
    "Defina DATABASE_URL (e opcionalmente DATABASE_URL_UNPOOLED) no .env.local.",
  );
  process.exit(1);
}

const EXPECTED_TABLES = [
  "listas_aprovacao",
  "itens_lista",
  "ofertas_lista",
  "eventos_lista",
  "versoes_lista",
];

function describeTarget(value) {
  try {
    const url = new URL(value);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return "(connection string inválida)";
  }
}

const client = new pg.Client({
  connectionString,
  ssl: connectionString.includes("localhost")
    ? undefined
    : { rejectUnauthorized: false },
});

try {
  await client.connect();
  console.log(`Conectado em ${describeTarget(connectionString)}`);

  const info = await client.query(
    "SELECT current_database() AS banco, current_user AS usuario, version() AS versao",
  );
  const { banco, usuario, versao } = info.rows[0];
  console.log(`Banco: ${banco}`);
  console.log(`Usuário: ${usuario}`);
  console.log(`Versão: ${String(versao).split(",")[0]}`);

  const tables = await client.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  );
  const existing = new Set(tables.rows.map((row) => row.table_name));
  const missing = EXPECTED_TABLES.filter((table) => !existing.has(table));

  if (missing.length > 0) {
    console.error(`\nTabelas ausentes: ${missing.join(", ")}`);
    console.error("Rode: npm run db:migrate");
    process.exitCode = 1;
  } else {
    console.log("\nTabelas do fluxo de aprovação:");
    for (const table of EXPECTED_TABLES) {
      const count = await client.query(
        `SELECT count(*)::int AS total FROM ${table}`,
      );
      console.log(`- ${table}: ${count.rows[0].total} registro(s)`);
    }
    console.log("\nBanco pronto para uso.");
  }
} catch (error) {
  console.error("\nFalha ao validar o banco:", error.message);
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
