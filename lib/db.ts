import { Pool, types, type PoolClient, type QueryResultRow } from "pg";

// Mantém DATE como "YYYY-MM-DD" para não deslocar o dia por fuso horário.
types.setTypeParser(1082, (value) => value);

const globalForPg = globalThis as unknown as {
  __merchantPrecosPool?: Pool;
};

export function getPool(): Pool {
  // Aceita também os nomes injetados pela integração Neon/Vercel.
  const connectionString =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL não configurada. Defina a connection string pooled do Neon.",
    );
  }

  if (!globalForPg.__merchantPrecosPool) {
    globalForPg.__merchantPrecosPool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: connectionString.includes("localhost")
        ? undefined
        : { rejectUnauthorized: false },
    });
    globalForPg.__merchantPrecosPool.on("error", (error) => {
      console.error("[pg] erro em conexão ociosa:", error);
    });
  }

  return globalForPg.__merchantPrecosPool;
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();

  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function query<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
) {
  return getPool().query<T>(text, values);
}
