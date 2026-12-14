import { approveApproval } from "@/lib/aprovacoes-store";
import { authUser } from "@/lib/auth";
import { handleApiError, jsonError } from "@/lib/api";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  let body: unknown;

  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const revisao = Number((body as { revisao?: unknown }).revisao);
  if (!Number.isFinite(revisao)) {
    return jsonError("Revisão inválida.", 400);
  }

  try {
    const approval = await approveApproval(id, revisao, authUser(req));
    return Response.json(approval, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
