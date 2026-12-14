import { getApproval, itemsToTrayLines, logDownload } from "@/lib/aprovacoes-store";
import { authUser } from "@/lib/auth";
import { handleApiError, jsonError } from "@/lib/api";
import { approvalExportFileName, textError } from "@/lib/tray-export";
import { buildTrayCsv } from "@/lib/tray";
import { buildTrayXlsx } from "@/lib/tray-xlsx";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const formato = new URL(req.url).searchParams.get("formato");

  if (formato !== "csv" && formato !== "xlsx") {
    return jsonError("Formato inválido. Use csv ou xlsx.", 400);
  }

  try {
    const approval = await getApproval(id);
    if (!approval) return jsonError("Lista não encontrada.", 404);

    if (approval.status !== "APROVADA") {
      return textError(
        "A lista precisa estar APROVADA para gerar o arquivo oficial.",
        409,
      );
    }

    const lines = itemsToTrayLines(approval.itensLista);
    const filename = approvalExportFileName(approval.codigo, formato);

    try {
      await logDownload(id, formato, authUser(req));
    } catch (error) {
      console.error("[download]", error);
    }

    if (formato === "csv") {
      const csv = buildTrayCsv(lines);
      return new Response(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "no-store",
          "X-Selected": String(approval.itens),
          "X-Exported": String(lines.length),
        },
      });
    }

    const file = buildTrayXlsx(lines);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Selected": String(approval.itens),
        "X-Exported": String(lines.length),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
