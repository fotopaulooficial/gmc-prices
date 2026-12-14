"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import ReportDialog from "@/app/components/report-dialog";
import TopBar from "@/app/components/topbar";
import {
  applyItemPrice,
  APPROVAL_STATUS_LABEL,
  type ApprovalDetail,
  type ApprovalItem,
} from "@/lib/aprovacoes";
import { downloadResponse } from "@/lib/download";
import {
  brlText,
  dateText,
  dateTimeText,
  discountText,
  pctText,
  signedBrl,
} from "@/lib/format";
import styles from "../../precos.module.css";

type Props = {
  initial: ApprovalDetail;
  pendingCount: number;
};

type ConfirmAction = "approve" | "reopen" | "cancel";

type ConfirmState = {
  action: ConfirmAction;
  title: string;
  message: string;
  label: string;
  danger?: boolean;
};

const EVENT_LABEL: Record<string, string> = {
  CRIACAO: "Lista criada",
  EDICAO: "Edição salva",
  APROVACAO: "Lista aprovada",
  REABERTURA: "Lista reaberta",
  CANCELAMENTO: "Lista cancelada",
  DOWNLOAD: "Arquivo oficial baixado",
};

const statusClass = (status: ApprovalDetail["status"]) => {
  if (status === "APROVADA") return styles.statusAprovada;
  if (status === "CANCELADA") return styles.statusCancelada;
  return styles.statusPendente;
};

const inputValue = (value: number) => value.toFixed(2);

export default function AprovacaoDetalhe({ initial, pendingCount }: Props) {
  const [saved, setSaved] = useState(initial);
  const [detail, setDetail] = useState(initial);
  const [pendingTotal, setPendingTotal] = useState(pendingCount);

  const [aplicarPromocao, setAplicarPromocao] = useState(
    initial.aplicarPromocao,
  );
  const [dataInicio, setDataInicio] = useState(
    initial.dataInicioPromocao ?? "",
  );
  const [dataFim, setDataFim] = useState(initial.dataFimPromocao ?? "");
  const [observacao, setObservacao] = useState(initial.observacao ?? "");

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");

  const pageSize = 20;
  const editable = detail.status === "PENDENTE";
  const visibleItems = detail.itensLista.filter(
    (item) => !removed.has(item.id),
  );

  const filteredItems = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return visibleItems;

    return visibleItems.filter((item) =>
      `${item.nome} ${item.trayId} ${item.ofertas
        .map((offer) => offer.googleId)
        .join(" ")}`
        .toLowerCase()
        .includes(term),
    );
  }, [visibleItems, query]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filteredItems.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const totals = useMemo(() => {
    const precoAtual = visibleItems.reduce(
      (sum, item) => sum + item.precoAtual,
      0,
    );
    const precoSugerido = visibleItems.reduce(
      (sum, item) => sum + item.precoSugerido,
      0,
    );
    const promocoes = visibleItems.filter((item) => item.promocao).length;
    const aumentos = visibleItems.filter(
      (item) => item.precoSugerido > item.precoAtual,
    ).length;
    const reducoes = visibleItems.filter(
      (item) => item.precoSugerido < item.precoAtual,
    ).length;

    return {
      precoAtual,
      precoSugerido,
      variacao: Math.round((precoSugerido - precoAtual) * 100) / 100,
      promocoes,
      aumentos,
      reducoes,
    };
  }, [visibleItems]);

  const dirty = useMemo(() => {
    if (removed.size > 0) return true;
    if (aplicarPromocao !== saved.aplicarPromocao) return true;
    if ((dataInicio || null) !== saved.dataInicioPromocao) return true;
    if ((dataFim || null) !== saved.dataFimPromocao) return true;
    if (observacao.trim() !== (saved.observacao ?? "").trim()) return true;

    const base = new Map(saved.itensLista.map((item) => [item.id, item]));
    return detail.itensLista.some((item) => {
      const original = base.get(item.id);
      return (
        !original ||
        Math.abs(item.precoSugerido - original.precoSugerido) > 0.001
      );
    });
  }, [
    detail.itensLista,
    saved,
    removed,
    aplicarPromocao,
    dataInicio,
    dataFim,
    observacao,
  ]);

  function resetLocal(updated: ApprovalDetail) {
    setSaved(updated);
    setDetail(updated);
    setAplicarPromocao(updated.aplicarPromocao);
    setDataInicio(updated.dataInicioPromocao ?? "");
    setDataFim(updated.dataFimPromocao ?? "");
    setObservacao(updated.observacao ?? "");
    setRemoved(new Set());
    setDrafts({});
    setPage(1);
  }

  function changePolicy(
    nextAplicar: boolean,
    nextInicio: string,
    nextFim: string,
  ) {
    setAplicarPromocao(nextAplicar);
    setDataInicio(nextInicio);
    setDataFim(nextFim);

    setDetail((current) => ({
      ...current,
      aplicarPromocao: nextAplicar,
      dataInicioPromocao: nextInicio || null,
      dataFimPromocao: nextFim || null,
      itensLista: current.itensLista.map((item) => ({
        ...item,
        ...applyItemPrice(item, item.precoSugerido, {
          aplicarPromocao: nextAplicar,
          dataInicioPromocao: nextInicio || null,
          dataFimPromocao: nextFim || null,
        }),
      })),
    }));
    setDrafts({});
  }

  function updateItemPrice(item: ApprovalItem, raw: string) {
    const value = Number(raw.replace(",", "."));

    if (!Number.isFinite(value) || value <= 0) {
      setError("Informe um preço sugerido maior que zero.");
      return;
    }

    setError("");
    setDetail((current) => ({
      ...current,
      itensLista: current.itensLista.map((currentItem) =>
        currentItem.id === item.id
          ? {
              ...currentItem,
              ...applyItemPrice(currentItem, value, {
                aplicarPromocao,
                dataInicioPromocao: dataInicio || null,
                dataFimPromocao: dataFim || null,
              }),
            }
          : currentItem,
      ),
    }));
    setDrafts((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
  }

  function restoreItem(item: ApprovalItem) {
    setDrafts((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    setDetail((current) => ({
      ...current,
      itensLista: current.itensLista.map((currentItem) =>
        currentItem.id === item.id
          ? {
              ...currentItem,
              ...applyItemPrice(currentItem, currentItem.precoSugeridoOriginal, {
                aplicarPromocao,
                dataInicioPromocao: dataInicio || null,
                dataFimPromocao: dataFim || null,
              }),
            }
          : currentItem,
      ),
    }));
  }

  function removeItem(item: ApprovalItem) {
    setRemoved((current) => new Set(current).add(item.id));
  }

  function undoRemovals() {
    setRemoved(new Set());
  }

  async function api<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(new URL(path, window.location.origin), {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });

    if (!response.ok) {
      const text = await response.text();
      let message = text;
      try {
        const parsed = JSON.parse(text);
        message = parsed.error ?? text;
      } catch {
        // mantém o texto original
      }
      throw new Error(message || "Não foi possível concluir a operação.");
    }

    return response.json() as Promise<T>;
  }

  function validatePolicy() {
    if (!aplicarPromocao) return true;
    if (!dataInicio || !dataFim) {
      setError("Informe a data inicial e a data final da promoção.");
      return false;
    }
    if (dataFim < dataInicio) {
      setError("A data final deve ser posterior à data inicial.");
      return false;
    }
    return true;
  }

  async function save() {
    if (!dirty || busy) return;
    if (!validatePolicy()) return;
    if (visibleItems.length === 0) {
      setError("A lista precisa ter ao menos um produto.");
      return;
    }

    setBusy("save");
    setError("");
    setSuccess("");

    try {
      const base = new Map(saved.itensLista.map((item) => [item.id, item]));
      const alteracoes = detail.itensLista
        .filter((item) => {
          const original = base.get(item.id);
          return (
            original &&
            !removed.has(item.id) &&
            Math.abs(item.precoSugerido - original.precoSugerido) > 0.001
          );
        })
        .map((item) => ({
          id: item.id,
          precoSugerido: item.precoSugerido,
        }));

      const updated = await api<ApprovalDetail>(
        `/api/aprovacoes/${detail.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            revisao: detail.revisao,
            aplicarPromocao,
            dataInicioPromocao: dataInicio || null,
            dataFimPromocao: dataFim || null,
            observacao,
            alteracoes,
            remover: Array.from(removed),
          }),
        },
      );

      resetLocal(updated);
      setSuccess("Alterações salvas.");
    } catch (requestError: any) {
      setError(requestError?.message || "Não foi possível salvar as alterações.");
    } finally {
      setBusy(null);
    }
  }

  async function runAction(action: ConfirmAction) {
    setBusy(action);
    setError("");
    setSuccess("");

    try {
      const path = `/api/aprovacoes/${detail.id}/${action === "approve" ? "aprovar" : action === "reopen" ? "reabrir" : "cancelar"}`;
      const body =
        action === "approve" ? JSON.stringify({ revisao: detail.revisao }) : "{}";
      const updated = await api<ApprovalDetail>(path, {
        method: "POST",
        body,
      });

      resetLocal(updated);
      setConfirm(null);

      if (action === "approve" || action === "cancel") {
        setPendingTotal((current) => Math.max(0, current - 1));
      } else {
        setPendingTotal((current) => current + 1);
      }

      setSuccess(
        action === "approve"
          ? "Lista aprovada. O arquivo oficial já pode ser baixado."
          : action === "reopen"
            ? "Lista reaberta para revisão. Aprove novamente para liberar o download."
            : "Lista cancelada.",
      );
    } catch (requestError: any) {
      setError(requestError?.message || "Não foi possível concluir a operação.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadOfficial(formato: "csv" | "xlsx") {
    if (busy) return;
    setBusy(`download-${formato}`);

    try {
      const response = await fetch(
        new URL(
          `/api/aprovacoes/${detail.id}/export?formato=${formato}`,
          window.location.origin,
        ),
      );
      await downloadResponse(
        response,
        `modelo-tray-${detail.codigo}.${formato}`,
      );
      setSuccess(
        `Arquivo ${formato.toUpperCase()} gerado a partir da versão aprovada.`,
      );
    } catch (requestError: any) {
      setError(requestError?.message || "Não foi possível gerar o arquivo.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadReport(tipo: "tray" | "precos", formato: "csv" | "xlsx") {
    setReportBusy(true);
    setReportError("");

    try {
      const response = await fetch(
        new URL(
          `/api/aprovacoes/${detail.id}/relatorio?tipo=${tipo}&formato=${formato}`,
          window.location.origin,
        ),
      );
      await downloadResponse(
        response,
        `relatorio-${tipo}-${detail.codigo}.${formato}`,
      );
      setReportOpen(false);
      setSuccess("Relatório gerado.");
    } catch (requestError: any) {
      setReportError(
        requestError?.message || "Não foi possível gerar o relatório.",
      );
    } finally {
      setReportBusy(false);
    }
  }

  const confirmContent: Record<ConfirmAction, Omit<ConfirmState, "action">> = {
    approve: {
      title: "Aprovar esta lista?",
      message: `A versão ${detail.versao} será aprovada e o arquivo oficial da Tray será liberado para download. Depois disso, a lista fica bloqueada para edição até ser reaberta.`,
      label: "Aprovar lista",
    },
    reopen: {
      title: "Reabrir lista para revisão?",
      message: `A lista voltará para “aguardando aprovação”, a versão passará para ${detail.versao + 1} e o download oficial será bloqueado até nova aprovação. A versão aprovada anterior fica no histórico.`,
      label: "Reabrir para revisão",
    },
    cancel: {
      title: "Cancelar esta lista?",
      message:
        "A lista ficará somente para consulta e não poderá mais ser editada ou aprovada.",
      label: "Cancelar lista",
      danger: true,
    },
  };

  return (
    <main className={styles.page}>
      <TopBar pending={pendingTotal} active="aprovacoes" />

      <div className={styles.backRow}>
        <Link className={styles.backLink} href="/aprovacoes">
          ← Voltar para listas
        </Link>
      </div>

      <div className={styles.titleRow}>
        <div>
          <div className={styles.detailCodeRow}>
            <h1 className={styles.h1}>{detail.codigo}</h1>
            <span
              className={`${styles.statusBadge} ${statusClass(detail.status)}`}
            >
              {APPROVAL_STATUS_LABEL[detail.status]}
            </span>
          </div>
          <p className={styles.lede}>
            Versão {detail.versao} · criada em {dateTimeText(detail.criadoEm)}
            {detail.criadoPor ? ` por ${detail.criadoPor}` : ""}.
            {detail.aprovadoEm
              ? ` Aprovada em ${dateTimeText(detail.aprovadoEm)}${
                  detail.aprovadoPor ? ` por ${detail.aprovadoPor}` : ""
                }.`
              : ""}
            {detail.reabertoEm
              ? ` Reaberta em ${dateTimeText(detail.reabertoEm)}.`
              : ""}
          </p>
        </div>

        <div className={styles.detailActions}>
          {editable && (
            <>
              <button
                type="button"
                className={styles.primary}
                onClick={save}
                disabled={!dirty || busy !== null}
              >
                {busy === "save" ? "Salvando..." : "Salvar alterações"}
              </button>
              <button
                type="button"
                className={styles.secondary}
                onClick={() =>
                  setConfirm({
                    action: "approve",
                    ...confirmContent.approve,
                  })
                }
                disabled={dirty || busy !== null || visibleItems.length === 0}
                title={
                  dirty
                    ? "Salve as alterações antes de aprovar."
                    : undefined
                }
              >
                Aprovar lista
              </button>
              <button
                type="button"
                className={styles.ghost}
                onClick={() =>
                  setConfirm({ action: "cancel", ...confirmContent.cancel })
                }
                disabled={busy !== null}
              >
                Cancelar
              </button>
            </>
          )}

          {detail.status === "APROVADA" && (
            <>
              <button
                type="button"
                className={styles.primary}
                onClick={() => downloadOfficial("xlsx")}
                disabled={busy !== null}
              >
                {busy === "download-xlsx" ? "Gerando..." : "Baixar XLSX da Tray"}
              </button>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => downloadOfficial("csv")}
                disabled={busy !== null}
              >
                {busy === "download-csv" ? "Gerando..." : "Baixar CSV da Tray"}
              </button>
              <button
                type="button"
                className={styles.ghost}
                onClick={() =>
                  setConfirm({ action: "reopen", ...confirmContent.reopen })
                }
                disabled={busy !== null}
              >
                Reabrir para revisão
              </button>
            </>
          )}

          <button
            type="button"
            className={styles.secondary}
            onClick={() => {
              setReportError("");
              setReportOpen(true);
            }}
            disabled={busy !== null}
          >
            Baixar relatório
          </button>
        </div>
      </div>

      {success && (
        <div className={styles.notice} role="status" aria-live="polite">
          <span>{success}</span>
          <button
            type="button"
            className={styles.noticeClose}
            onClick={() => setSuccess("")}
            aria-label="Fechar aviso"
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className={styles.errorInline} role="alert">
          {error}
        </div>
      )}

      <section className={styles.stats} aria-label="Resumo da lista">
        <div className={styles.stat}>
          <div className={styles.statLabel}>Produtos</div>
          <div className={styles.statValue}>{visibleItems.length}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Total atual</div>
          <div className={styles.statValue}>{brlText(totals.precoAtual)}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Total sugerido</div>
          <div className={styles.statValue}>{brlText(totals.precoSugerido)}</div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Variação</div>
          <div
            className={`${styles.statValue} ${
              totals.variacao > 0
                ? styles.negative
                : totals.variacao < 0
                  ? styles.positive
                  : styles.muted
            }`}
          >
            {signedBrl(totals.variacao)}
          </div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Aumentos / reduções</div>
          <div className={styles.statValue}>
            {totals.aumentos} / {totals.reducoes}
          </div>
        </div>
        <div className={styles.stat}>
          <div className={styles.statLabel}>Promoções</div>
          <div className={styles.statValue}>{totals.promocoes}</div>
        </div>
      </section>

      <section className={styles.policy} aria-labelledby="politica-lista">
        <div>
          <h2 id="politica-lista" className={styles.policyTitle}>
            Política e promoção
          </h2>
          <p className={styles.policyText}>
            Desconto original de {detail.descontoPct.toLocaleString("pt-BR")}% ·
            {detail.naoAumentar ? " não aumentar preços" : " permitir aumento"} ·
            {detail.aplicarPromocao
              ? " promoção aplicada"
              : " sem promoção"}
            {detail.capturadoEm
              ? ` · preços capturados em ${dateTimeText(detail.capturadoEm)}`
              : ""}
            .
          </p>
        </div>

        {editable ? (
          <div className={styles.policyControls}>
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={aplicarPromocao}
                onChange={(event) =>
                  changePolicy(event.target.checked, dataInicio, dataFim)
                }
              />
              <span>Aplicar como promoção</span>
            </label>

            {aplicarPromocao && (
              <div className={styles.policyDateRow}>
                <div className={styles.field}>
                  <label htmlFor="lista-data-inicio">Data inicial</label>
                  <div className={styles.inputWrap}>
                    <input
                      id="lista-data-inicio"
                      type="date"
                      value={dataInicio}
                      onChange={(event) =>
                        changePolicy(
                          aplicarPromocao,
                          event.target.value,
                          dataFim,
                        )
                      }
                    />
                  </div>
                </div>
                <div className={styles.field}>
                  <label htmlFor="lista-data-fim">Data final</label>
                  <div className={styles.inputWrap}>
                    <input
                      id="lista-data-fim"
                      type="date"
                      value={dataFim}
                      min={dataInicio || undefined}
                      onChange={(event) =>
                        changePolicy(
                          aplicarPromocao,
                          dataInicio,
                          event.target.value,
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            <label className={styles.formField}>
              <span>Observação</span>
              <input
                className={styles.control}
                value={observacao}
                onChange={(event) => setObservacao(event.target.value)}
                placeholder="Opcional"
              />
            </label>
          </div>
        ) : (
          <div className={styles.policyText}>
            {detail.aplicarPromocao && detail.dataInicioPromocao
              ? `Promoção de ${dateText(detail.dataInicioPromocao)} a ${dateText(
                  detail.dataFimPromocao,
                )}.`
              : "Sem promoção."}
            {detail.observacao ? ` Observação: ${detail.observacao}` : ""}
          </div>
        )}
      </section>

      <section className={styles.panel} aria-label="Produtos da lista">
        <div className={styles.panelHeader}>
          <div>
            <div className={styles.panelTitle}>Produtos</div>
            <div className={styles.panelMeta}>
              {filteredItems.length} de {visibleItems.length} produtos
              {removed.size > 0
                ? ` · ${removed.size} removido(s) nesta edição`
                : ""}
            </div>
          </div>

          <div className={styles.headerActions}>
            {removed.size > 0 && (
              <button
                type="button"
                className={styles.ghost}
                onClick={undoRemovals}
                disabled={busy !== null}
              >
                Desfazer remoções
              </button>
            )}
            <label className={styles.search}>
              <span className={styles.srOnly}>Buscar produto</span>
              <input
                className={styles.control}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Buscar por nome, ID Tray ou ID Google"
              />
            </label>
          </div>
        </div>

        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.th}>Produto</th>
                <th className={`${styles.th} ${styles.colNum}`}>Preço atual</th>
                <th className={`${styles.th} ${styles.colNum}`}>Referência</th>
                <th className={`${styles.th} ${styles.colNum}`}>Diferença</th>
                <th className={`${styles.th} ${styles.colNum}`}>
                  Preço sugerido
                </th>
                <th className={`${styles.th} ${styles.colNum}`}>Desconto</th>
                <th className={styles.th}>Promoção</th>
                {editable && <th className={styles.th} />}
              </tr>
            </thead>
            <tbody>
              {pageItems.map((item) => (
                <tr key={item.id} className={styles.row}>
                  <td className={styles.td}>
                    <div className={styles.productName}>{item.nome}</div>
                    <div className={styles.productMeta}>
                      <span>Tray {item.trayId || "—"}</span>
                      {item.variacao && (
                        <span className={styles.tag}>variação</span>
                      )}
                      {item.editadoManualmente && (
                        <span className={styles.tagEdited}>editado</span>
                      )}
                      {item.ofertas.length > 1 && (
                        <>
                          <span className={styles.dot}>·</span>
                          <span>{item.ofertas.length} ofertas</span>
                        </>
                      )}
                    </div>

                    {item.ofertas.length > 1 && (
                      <details className={styles.offerDetails}>
                        <summary>Ver ofertas</summary>
                        <div className={styles.offerList}>
                          {item.ofertas.map((offer) => (
                            <div
                              key={offer.googleId}
                              className={styles.offerRow}
                            >
                              <span className={styles.offerName}>
                                {offer.titulo}
                              </span>
                              <span className={styles.offerMeta}>
                                {offer.googleId} · atual{" "}
                                {brlText(offer.preco)} · ref.{" "}
                                {brlText(offer.referencia)} · sug.{" "}
                                {brlText(offer.precoSugeridoCalculado)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </td>

                  <td className={`${styles.td} ${styles.colNum}`}>
                    {brlText(item.precoAtual)}
                  </td>
                  <td className={`${styles.td} ${styles.colNum}`}>
                    {brlText(item.precoReferencia)}
                  </td>
                  <td
                    className={`${styles.td} ${styles.colNum} ${
                      item.diferencaPct == null
                        ? styles.muted
                        : item.diferencaPct < 0
                          ? styles.positive
                          : item.diferencaPct > 0
                            ? styles.negative
                            : styles.muted
                    }`}
                  >
                    {pctText(item.diferencaPct)}
                  </td>
                  <td className={`${styles.td} ${styles.colNum}`}>
                    {editable ? (
                      <input
                        className={styles.editInput}
                        type="number"
                        min="0.01"
                        step="0.01"
                        inputMode="decimal"
                        value={drafts[item.id] ?? inputValue(item.precoSugerido)}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [item.id]: event.target.value,
                          }))
                        }
                        onBlur={(event) => {
                          const raw = event.target.value;
                          if (raw.trim() === "") {
                            setDrafts((current) => {
                              const next = { ...current };
                              delete next[item.id];
                              return next;
                            });
                            return;
                          }
                          updateItemPrice(item, raw);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur();
                        }}
                        aria-label={`Preço sugerido de ${item.nome}`}
                      />
                    ) : (
                      <span className={styles.suggested}>
                        {brlText(item.precoSugerido)}
                      </span>
                    )}
                  </td>
                  <td className={`${styles.td} ${styles.colNum}`}>
                    {discountText(item.descontoPct)}
                  </td>
                  <td className={styles.td}>
                    {item.promocao ? (
                      <span className={styles.promoYes}>
                        Sim
                        <span className={styles.promoDates}>
                          {dateText(item.dataInicioPromocao)} a{" "}
                          {dateText(item.dataFimPromocao)}
                        </span>
                      </span>
                    ) : (
                      <span className={styles.muted}>—</span>
                    )}
                  </td>
                  {editable && (
                    <td className={`${styles.td} ${styles.colNum}`}>
                      <div className={styles.rowActions}>
                        {item.precoSugerido !== item.precoSugeridoOriginal && (
                          <button
                            type="button"
                            className={styles.ghostSmall}
                            onClick={() => restoreItem(item)}
                            disabled={busy !== null}
                          >
                            Restaurar
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.removeButton}
                          onClick={() => removeItem(item)}
                          disabled={busy !== null}
                          aria-label={`Remover ${item.nome}`}
                          title="Remover da lista"
                        >
                          ×
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}

              {pageItems.length === 0 && (
                <tr>
                  <td
                    className={styles.empty}
                    colSpan={editable ? 8 : 7}
                  >
                    Nenhum produto encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className={styles.panelFooter}>
          <span className={styles.pageInfo}>
            Mostrando{" "}
            {filteredItems.length === 0
              ? 0
              : (currentPage - 1) * pageSize + 1}
            –{Math.min(currentPage * pageSize, filteredItems.length)} de{" "}
            {filteredItems.length} produtos
          </span>

          {filteredItems.length > pageSize && (
            <nav className={styles.pagination} aria-label="Paginação">
              <button
                type="button"
                className={styles.paginationButton}
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage <= 1}
              >
                ‹ Anterior
              </button>
              <span className={styles.paginationStatus}>
                Página <strong>{currentPage}</strong> de {totalPages}
              </span>
              <button
                type="button"
                className={styles.paginationButton}
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage >= totalPages}
              >
                Próximo ›
              </button>
            </nav>
          )}
        </div>
      </section>

      {detail.versoes.length > 0 && (
        <section className={styles.panel} aria-label="Histórico de versões">
          <div className={styles.panelHeader}>
            <div>
              <div className={styles.panelTitle}>Histórico de versões</div>
              <div className={styles.panelMeta}>
                Cada aprovação gera um snapshot imutável.
              </div>
            </div>
          </div>
          <div className={styles.historyList}>
            {detail.versoes.map((versao) => (
              <div key={versao.versao} className={styles.historyRow}>
                <span>
                  Versão <strong>{versao.versao}</strong>
                </span>
                <span className={styles.muted}>
                  aprovada em {dateTimeText(versao.aprovadoEm)}
                  {versao.aprovadoPor ? ` por ${versao.aprovadoPor}` : ""}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {detail.eventos.length > 0 && (
        <section className={styles.panel} aria-label="Histórico de eventos">
          <div className={styles.panelHeader}>
            <div>
              <div className={styles.panelTitle}>Histórico de eventos</div>
              <div className={styles.panelMeta}>
                Auditoria de criação, edições, aprovações e downloads.
              </div>
            </div>
          </div>
          <div className={styles.historyList}>
            {detail.eventos.map((evento) => (
              <div key={evento.id} className={styles.historyRow}>
                <span>
                  <strong>{EVENT_LABEL[evento.tipo] ?? evento.tipo}</strong>
                </span>
                <span className={styles.muted}>
                  {dateTimeText(evento.criadoEm)}
                  {evento.usuario ? ` por ${evento.usuario}` : ""}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <ReportDialog
        open={reportOpen}
        busy={reportBusy}
        error={reportError}
        onClose={() => {
          if (!reportBusy) setReportOpen(false);
        }}
        onDownload={downloadReport}
      />

      {confirm && (
        <div
          className={styles.overlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && busy === null) {
              setConfirm(null);
            }
          }}
        >
          <div
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirmar-lista-titulo"
          >
            <div className={styles.dialogHeader}>
              <div>
                <h2
                  id="confirmar-lista-titulo"
                  className={styles.dialogTitle}
                >
                  {confirm.title}
                </h2>
                <p className={styles.dialogLede}>{confirm.message}</p>
              </div>
              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setConfirm(null)}
                disabled={busy !== null}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            <div className={styles.dialogBody}>
              <div className={styles.dialogNote}>
                Produtos na lista: <strong>{visibleItems.length}</strong> · Total
                atual: <strong>{brlText(totals.precoAtual)}</strong> · Total
                sugerido: <strong>{brlText(totals.precoSugerido)}</strong> ·
                Variação: <strong>{signedBrl(totals.variacao)}</strong>.
              </div>

              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => setConfirm(null)}
                  disabled={busy !== null}
                >
                  Voltar
                </button>
                <button
                  type="button"
                  className={confirm.danger ? styles.dangerButton : styles.primary}
                  onClick={() => runAction(confirm.action)}
                  disabled={busy !== null}
                >
                  {busy ? "Processando..." : confirm.label}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
