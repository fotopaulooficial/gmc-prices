import { buildApprovalItems, isApprovalStatus } from "@/lib/aprovacoes";
import { createApproval, listApprovals } from "@/lib/aprovacoes-store";
import { authUser } from "@/lib/auth";
import { handleApiError, jsonError } from "@/lib/api";
import { resolveSelection } from "@/lib/tray-export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const statusParam = new URL(req.url).searchParams.get("status");

  if (statusParam && !isApprovalStatus(statusParam)) {
    return jsonError("Status inválido.", 400);
  }

  try {
    const listas = await listApprovals(
      statusParam ? (statusParam as "PENDENTE" | "APROVADA" | "CANCELADA") : null,
    );

    return Response.json(
      { listas },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: Request) {
  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return jsonError("Corpo da requisição inválido.", 400);
  }

  const selection = await resolveSelection(body);
  if (!selection.ok) {
    return jsonError(selection.message, selection.status);
  }

  const data = body as { observacao?: unknown };
  const observacao =
    typeof data.observacao === "string" && data.observacao.trim()
      ? data.observacao.trim()
      : null;

  try {
    const items = buildApprovalItems(selection.rows, selection.descontoPct, {
      naoAumentar: selection.naoAumentar,
      promocao: selection.aplicarPromocao,
      dataInicioPromocao: selection.dataInicioPromocao ?? undefined,
      dataFimPromocao: selection.dataFimPromocao ?? undefined,
    });

    if (items.length === 0) {
      return jsonError(
        "Não foi possível identificar o código Tray dos produtos selecionados.",
        400,
      );
    }

    const approval = await createApproval({
      items,
      policy: {
        descontoPct: selection.descontoPct,
        naoAumentar: selection.naoAumentar,
        aplicarPromocao: selection.aplicarPromocao,
        dataInicioPromocao: selection.dataInicioPromocao,
        dataFimPromocao: selection.dataFimPromocao,
      },
      observacao,
      capturadoEm: selection.capturedAt,
      user: authUser(req),
    });

    return Response.json(approval, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
