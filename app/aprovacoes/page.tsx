import Link from "next/link";

import TopBar from "@/app/components/topbar";
import {
  APPROVAL_STATUS_LABEL,
  isApprovalStatus,
  type ApprovalStatus,
} from "@/lib/aprovacoes";
import { getApprovalCounts, listApprovals } from "@/lib/aprovacoes-store";
import { brlText, dateTimeText, signedBrl } from "@/lib/format";
import styles from "../precos.module.css";

export const dynamic = "force-dynamic";

type SP = { status?: string };

type Filter = ApprovalStatus | "TODAS";

const statusClass = (status: ApprovalStatus) => {
  if (status === "APROVADA") return styles.statusAprovada;
  if (status === "CANCELADA") return styles.statusCancelada;
  return styles.statusPendente;
};

export default async function AprovacoesPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const filter: Filter =
    sp.status === "TODAS"
      ? "TODAS"
      : isApprovalStatus(sp.status)
        ? sp.status
        : "PENDENTE";

  let listas: Awaited<ReturnType<typeof listApprovals>> = [];
  let counts = { PENDENTE: 0, APROVADA: 0, CANCELADA: 0 };
  let erro = "";

  try {
    const [rows, totals] = await Promise.all([
      listApprovals(filter === "TODAS" ? null : filter),
      getApprovalCounts(),
    ]);
    listas = rows;
    counts = totals;
  } catch (error: any) {
    erro =
      error?.message ||
      "Não foi possível carregar as listas. Verifique a conexão com o banco.";
  }

  const tabs: { label: string; value: Filter; count?: number }[] = [
    { label: "Aguardando", value: "PENDENTE", count: counts.PENDENTE },
    { label: "Aprovadas", value: "APROVADA", count: counts.APROVADA },
    { label: "Canceladas", value: "CANCELADA", count: counts.CANCELADA },
    { label: "Todas", value: "TODAS" },
  ];

  return (
    <main className={styles.page}>
      <TopBar pending={counts.PENDENTE} active="aprovacoes" />

      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.h1}>Listas de aprovação</h1>
          <p className={styles.lede}>
            Listas de preços sugeridos aguardando revisão, já aprovadas ou
            canceladas. O arquivo oficial da Tray só é liberado após a
            aprovação.
          </p>
        </div>
      </div>

      {erro ? (
        <section className={styles.errorPanel} role="alert">
          <strong>Falha ao carregar as listas.</strong>
          <pre className={styles.errorText}>{erro}</pre>
          <p className={styles.policyText}>
            Confira se o schema foi aplicado no Neon e se a variável
            <code> DATABASE_URL </code> está configurada.
          </p>
        </section>
      ) : (
        <>
          <nav className={styles.tabs} aria-label="Filtrar listas por status">
            {tabs.map((tab) => {
              const href =
                tab.value === "TODAS"
                  ? "/aprovacoes?status=TODAS"
                  : `/aprovacoes?status=${tab.value}`;

              return (
                <Link
                  key={tab.value}
                  href={href}
                  className={`${styles.tab} ${
                    filter === tab.value ? styles.tabActive : ""
                  }`}
                >
                  {tab.label}
                  {tab.count != null && (
                    <span className={styles.tabCount}>{tab.count}</span>
                  )}
                </Link>
              );
            })}
          </nav>

          <section className={styles.panel} aria-label="Listas de aprovação">
            <div className={styles.panelHeader}>
              <div>
                <div className={styles.panelTitle}>
                  {filter === "TODAS"
                    ? "Todas as listas"
                    : APPROVAL_STATUS_LABEL[filter]}
                </div>
                <div className={styles.panelMeta}>
                  {listas.length}{" "}
                  {listas.length === 1 ? "lista encontrada" : "listas encontradas"}
                </div>
              </div>
            </div>

            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.th}>Lista</th>
                    <th className={styles.th}>Status</th>
                    <th className={`${styles.th} ${styles.colNum}`}>Versão</th>
                    <th className={styles.th}>Criada em</th>
                    <th className={`${styles.th} ${styles.colNum}`}>Itens</th>
                    <th className={`${styles.th} ${styles.colNum}`}>
                      Total atual
                    </th>
                    <th className={`${styles.th} ${styles.colNum}`}>
                      Total sugerido
                    </th>
                    <th className={`${styles.th} ${styles.colNum}`}>
                      Variação
                    </th>
                    <th className={styles.th} />
                  </tr>
                </thead>
                <tbody>
                  {listas.map((lista) => (
                    <tr key={lista.id} className={styles.row}>
                      <td className={styles.td}>
                        <div className={styles.productName}>{lista.codigo}</div>
                        <div className={styles.productMeta}>
                          <span>
                            {lista.promocoes}{" "}
                            {lista.promocoes === 1 ? "promoção" : "promoções"}
                          </span>
                          {lista.variacoes > 0 && (
                            <>
                              <span className={styles.dot}>·</span>
                              <span>{lista.variacoes} variações</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className={styles.td}>
                        <span
                          className={`${styles.statusBadge} ${statusClass(
                            lista.status,
                          )}`}
                        >
                          {APPROVAL_STATUS_LABEL[lista.status]}
                        </span>
                      </td>
                      <td className={`${styles.td} ${styles.colNum}`}>
                        {lista.versao}
                      </td>
                      <td className={styles.td}>
                        {dateTimeText(lista.criadoEm)}
                      </td>
                      <td className={`${styles.td} ${styles.colNum}`}>
                        {lista.itens}
                      </td>
                      <td className={`${styles.td} ${styles.colNum}`}>
                        {brlText(lista.precoAtualTotal)}
                      </td>
                      <td className={`${styles.td} ${styles.colNum}`}>
                        {brlText(lista.precoSugeridoTotal)}
                      </td>
                      <td
                        className={`${styles.td} ${styles.colNum} ${
                          lista.variacaoTotal > 0
                            ? styles.negative
                            : lista.variacaoTotal < 0
                              ? styles.positive
                              : styles.muted
                        }`}
                      >
                        {signedBrl(lista.variacaoTotal)}
                      </td>
                      <td className={`${styles.td} ${styles.colNum}`}>
                        <Link
                          className={styles.secondary}
                          href={`/aprovacoes/${lista.id}`}
                        >
                          Abrir
                        </Link>
                      </td>
                    </tr>
                  ))}

                  {listas.length === 0 && (
                    <tr>
                      <td className={styles.empty} colSpan={9}>
                        Nenhuma lista encontrada. Selecione produtos na{" "}
                        <Link href="/">tela de preços</Link> e envie para
                        aprovação.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
