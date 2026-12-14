import Link from "next/link";
import { notFound } from "next/navigation";

import TopBar from "@/app/components/topbar";
import { getApproval, getApprovalCounts } from "@/lib/aprovacoes-store";
import styles from "../../precos.module.css";
import AprovacaoDetalhe from "./aprovacao-detalhe";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export default async function AprovacaoPage({ params }: Params) {
  const { id } = await params;

  let approval = null;
  let pending = 0;
  let erro = "";

  try {
    const [detail, counts] = await Promise.all([
      getApproval(id),
      getApprovalCounts().catch(() => ({
        PENDENTE: 0,
        APROVADA: 0,
        CANCELADA: 0,
      })),
    ]);
    approval = detail;
    pending = counts.PENDENTE;
  } catch (error: any) {
    erro =
      error?.message ||
      "Não foi possível carregar a lista. Verifique a conexão com o banco.";
  }

  if (erro) {
    return (
      <main className={styles.page}>
        <TopBar pending={0} active="aprovacoes" />
        <div className={styles.backRow}>
          <Link className={styles.backLink} href="/aprovacoes">
            ← Voltar para listas
          </Link>
        </div>
        <section className={styles.errorPanel} role="alert">
          <strong>Falha ao carregar a lista.</strong>
          <pre className={styles.errorText}>{erro}</pre>
        </section>
      </main>
    );
  }

  if (!approval) notFound();

  return <AprovacaoDetalhe initial={approval} pendingCount={pending} />;
}
