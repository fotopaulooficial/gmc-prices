import { buildApprovalItems } from "@/lib/aprovacoes";
import { handleApiError, jsonError } from "@/lib/api";
import { buildReportCsv, buildReportRows, buildReportXlsx } from "@/lib/relatorios";
import { reportFileName, resolveSelection } from "@/lib/tray-export";
import { buildTrayCsv } from "@/lib/tray";
import { buildTrayXlsx } from "@/lib/tray-xlsx";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;

  try {
    body = await req.json();
  } catch {
    return jsonError("Corpo da requisição inválido.", 400);
  }

  const data = body as { tipo?: unknown; formato?: unknown };
  const tipo = data.tipo;
  const formato = data.formato;

  if (tipo !== "tray" && tipo !== "precos") {
    return jsonError("Tipo de relatório inválido. Use tray ou precos.", 400);
  }
  if (formato !== "csv" && formato !== "xlsx") {
    return jsonError("Formato inválido. Use csv ou xlsx.", 400);
  }

  const selection = await resolveSelection(body);
  if (!selection.ok) {
    return jsonError(selection.message, selection.status);
  }

  try {
    const filename = reportFileName(tipo, formato);

    if (tipo === "tray") {
      if (formato === "csv") {
        return new Response(buildTrayCsv(selection.lines), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
            "Cache-Control": "no-store",
          },
        });
      }

      return new Response(new Uint8Array(buildTrayXlsx(selection.lines)), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const items = buildApprovalItems(selection.rows, selection.descontoPct, {
      naoAumentar: selection.naoAumentar,
      promocao: selection.aplicarPromocao,
      dataInicioPromocao: selection.dataInicioPromocao ?? undefined,
      dataFimPromocao: selection.dataFimPromocao ?? undefined,
    });
    const rows = buildReportRows(items);

    if (formato === "csv") {
      return new Response(buildReportCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response(new Uint8Array(buildReportXlsx(rows)), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
