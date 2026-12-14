import { getApprovalCounts } from "@/lib/aprovacoes-store";
import { getPrecos, type Row } from "@/lib/merchant";
import PrecosApp from "./precos-app";

export const dynamic = "force-dynamic";

type SP = { atualizar?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;

  let rows: Row[] = [];
  let erro = "";
  try {
    rows = await getPrecos(sp.atualizar === "1");
  } catch (e: any) {
    erro = e?.response?.data?.error?.message || e?.message || String(e);
  }

  let pendentes = 0;
  try {
    pendentes = (await getApprovalCounts()).PENDENTE;
  } catch {
    // A tela de preços continua funcionando mesmo sem banco configurado.
  }

  return <PrecosApp rows={rows} erro={erro} pendentes={pendentes} />;
}
