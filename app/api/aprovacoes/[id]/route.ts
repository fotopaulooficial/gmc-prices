import { isoDate } from "@/lib/aprovacoes";
import { getApproval, updateApproval } from "@/lib/aprovacoes-store";
import { authUser } from "@/lib/auth";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;

  try {
    const approval = await getApproval(id);
    if (!approval) return jsonError("Lista não encontrada.", 404);

    return Response.json(approval, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return jsonError("Corpo da requisição inválido.", 400);
  }

  const data = body as {
    revisao?: unknown;
    aplicarPromocao?: unknown;
    dataInicioPromocao?: unknown;
    dataFimPromocao?: unknown;
    observacao?: unknown;
    alteracoes?: unknown;
    remover?: unknown;
  };

  const revisao = Number(data.revisao);
  if (!Number.isFinite(revisao)) {
    return jsonError("Revisão inválida.", 400);
  }

  const aplicarPromocao = data.aplicarPromocao === true;
  const dataInicioPromocao = isoDate(data.dataInicioPromocao);
  const dataFimPromocao = isoDate(data.dataFimPromocao);
  const observacao =
    typeof data.observacao === "string" && data.observacao.trim()
      ? data.observacao.trim()
      : null;

  const alteracoes = Array.isArray(data.alteracoes)
    ? data.alteracoes
        .map((change) => {
          const item = change as { id?: unknown; precoSugerido?: unknown };
          return {
            id: typeof item.id === "string" ? item.id : "",
            precoSugerido: Number(item.precoSugerido),
          };
        })
        .filter((change) => change.id && Number.isFinite(change.precoSugerido))
    : [];

  const remover = Array.isArray(data.remover)
    ? data.remover.filter(
        (item): item is string => typeof item === "string" && item.length > 0,
      )
    : [];

  try {
    const updated = await updateApproval(
      id,
      {
        revisao,
        aplicarPromocao,
        dataInicioPromocao,
        dataFimPromocao,
        observacao,
        alteracoes,
        remover,
      },
      authUser(req),
    );

    return Response.json(updated, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
