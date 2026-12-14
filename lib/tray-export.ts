import { getPrecosSnapshot, type Row } from "@/lib/merchant";
import { buildTrayLines, clampDiscount, type TrayLine } from "@/lib/tray";

export type SelectionResult =
  | {
      ok: true;
      rows: Row[];
      lines: TrayLine[];
      descontoPct: number;
      naoAumentar: boolean;
      aplicarPromocao: boolean;
      dataInicioPromocao: string | null;
      dataFimPromocao: string | null;
      capturedAt: Date;
    }
  | {
      ok: false;
      status: number;
      message: string;
    };

const isoDate = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

/**
 * Valida os dados de seleção e busca os produtos no cache do Merchant.
 * O CSV/XLSX é sempre gerado no servidor para não confiar em preços
 * enviados pelo navegador.
 */
export async function resolveSelection(body: unknown): Promise<SelectionResult> {
  const data = (body && typeof body === "object" ? body : {}) as {
    ids?: unknown;
    descontoPct?: unknown;
    naoAumentar?: unknown;
    aplicarPromocao?: unknown;
    dataPromocaoInicio?: unknown;
    dataPromocaoFim?: unknown;
  };

  const ids = Array.isArray(data.ids)
    ? Array.from(
        new Set(
          data.ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          ),
        ),
      )
    : [];

  if (ids.length === 0) {
    return { ok: false, status: 400, message: "Selecione ao menos um produto." };
  }
  if (ids.length > 5000) {
    return {
      ok: false,
      status: 400,
      message: "Selecione no máximo 5000 produtos por exportação.",
    };
  }

  const descontoPct = clampDiscount(Number(data.descontoPct ?? 0));
  if (!Number.isFinite(Number(data.descontoPct ?? 0))) {
    return {
      ok: false,
      status: 400,
      message: "Percentual de desconto inválido.",
    };
  }

  const naoAumentar = data.naoAumentar === true;
  const aplicarPromocao = data.aplicarPromocao === true;
  const dataInicioPromocao = isoDate(data.dataPromocaoInicio);
  const dataFimPromocao = isoDate(data.dataPromocaoFim);

  if (aplicarPromocao) {
    if (!dataInicioPromocao || !dataFimPromocao) {
      return {
        ok: false,
        status: 400,
        message: "Informe a data inicial e a data final da promoção.",
      };
    }
    if (dataFimPromocao < dataInicioPromocao) {
      return {
        ok: false,
        status: 400,
        message: "A data final da promoção deve ser posterior à data inicial.",
      };
    }
  }

  let rows: Row[];
  let capturedAt: Date;
  try {
    const snapshot = await getPrecosSnapshot();
    rows = snapshot.rows;
    capturedAt = snapshot.capturedAt;
  } catch (error: any) {
    return {
      ok: false,
      status: 500,
      message:
        error?.response?.data?.error?.message ||
        error?.message ||
        "Falha ao buscar os dados do Merchant.",
    };
  }

  const byId = new Map(rows.map((row) => [row.id, row]));
  const selected = ids
    .map((id) => byId.get(id))
    .filter((row): row is Row => Boolean(row));

  if (selected.length === 0) {
    return {
      ok: false,
      status: 409,
      message:
        "Os produtos selecionados não estão mais disponíveis. Atualize os dados e tente novamente.",
    };
  }
  if (selected.length !== ids.length) {
    return {
      ok: false,
      status: 409,
      message:
        "Alguns produtos selecionados não estão mais disponíveis. Atualize os dados e tente novamente.",
    };
  }

  const lines = buildTrayLines(selected, descontoPct, {
    naoAumentar,
    promocao: aplicarPromocao,
    dataInicioPromocao: dataInicioPromocao ?? undefined,
    dataFimPromocao: dataFimPromocao ?? undefined,
  });

  if (lines.length === 0) {
    return {
      ok: false,
      status: 400,
      message:
        "Não foi possível identificar o código Tray dos produtos selecionados.",
    };
  }

  return {
    ok: true,
    rows: selected,
    lines,
    descontoPct,
    naoAumentar,
    aplicarPromocao,
    dataInicioPromocao: aplicarPromocao ? dataInicioPromocao : null,
    dataFimPromocao: aplicarPromocao ? dataFimPromocao : null,
    capturedAt,
  };
}

export async function loadSelection(req: Request): Promise<SelectionResult> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, status: 400, message: "Corpo da requisição inválido." };
  }

  return resolveSelection(body);
}

export function exportFileName(extension: "csv" | "xlsx") {
  const date = new Date().toISOString().slice(0, 10);
  return `modelo-tray-${date}.${extension}`;
}

export function approvalExportFileName(
  codigo: string,
  extension: "csv" | "xlsx",
) {
  const date = new Date().toISOString().slice(0, 10);
  return `modelo-tray-${date}-${codigo}.${extension}`;
}

export function reportFileName(
  kind: "tray" | "precos",
  extension: "csv" | "xlsx",
  codigo?: string,
) {
  const date = new Date().toISOString().slice(0, 10);
  const suffix = codigo ? `-${codigo}` : "";
  return `relatorio-${kind}-${date}${suffix}.${extension}`;
}

export function textError(message: string, status: number) {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
