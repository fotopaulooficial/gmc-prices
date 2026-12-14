import { getApproval, itemsToTrayLines } from "@/lib/aprovacoes-store";
import { handleApiError, jsonError } from "@/lib/api";
import { buildReportCsv, buildReportRows, buildReportXlsx } from "@/lib/relatorios";
import { reportFileName } from "@/lib/tray-export";
import { buildTrayCsv } from "@/lib/tray";
import { buildTrayXlsx } from "@/lib/tray-xlsx";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const searchParams = new URL(req.url).searchParams;
  const tipo = searchParams.get("tipo");
  const formato = searchParams.get("formato");

  if (tipo !== "tray" && tipo !== "precos") {
    return jsonError("Tipo de relatório inválido. Use tray ou precos.", 400);
  }
  if (formato !== "csv" && formato !== "xlsx") {
    return jsonError("Formato inválido. Use csv ou xlsx.", 400);
  }

  try {
    const approval = await getApproval(id);
    if (!approval) return jsonError("Lista não encontrada.", 404);

    const filename = reportFileName(tipo, formato, approval.codigo);

    if (tipo === "tray") {
      const lines = itemsToTrayLines(approval.itensLista);

      if (formato === "csv") {
        return new Response(buildTrayCsv(lines), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="${filename}"`,
            "Cache-Control": "no-store",
          },
        });
      }

      return new Response(new Uint8Array(buildTrayXlsx(lines)), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const rows = buildReportRows(approval.itensLista, {
      codigo: approval.codigo,
      status: approval.status,
      versao: approval.versao,
    });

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
