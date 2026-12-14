import { ApprovalStoreError } from "@/lib/aprovacoes-store";

export function jsonError(message: string, status: number) {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export function handleApiError(error: unknown) {
  if (error instanceof ApprovalStoreError) {
    return jsonError(error.message, error.status);
  }

  const message = error instanceof Error ? error.message : "";
  const code = (error as { code?: string } | null)?.code;

  if (message.includes("DATABASE_URL")) {
    return jsonError(
      "Banco de dados não configurado. Defina DATABASE_URL no ambiente.",
      503,
    );
  }

  if (code === "42P01") {
    return jsonError(
      "Schema do banco não aplicado. Rode npm run db:migrate.",
      503,
    );
  }

  console.error("[aprovacoes]", error);
  return jsonError("Erro interno ao processar a solicitação.", 500);
}
