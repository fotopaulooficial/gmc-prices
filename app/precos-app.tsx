"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import ReportDialog from "@/app/components/report-dialog";
import TopBar from "@/app/components/topbar";
import { downloadResponse } from "@/lib/download";
import type { Row } from "@/lib/merchant";

import {
  buildTrayLines,
  isVariationOffer,
  offerIdToTrayId,
  roundMoney,
  suggestedPrice,
} from "@/lib/tray";

import styles from "./precos.module.css";

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const brlText = (value: number | null) =>
  value == null ? "—" : brl.format(value);

const pctText = (value: number | null) => {
  if (value == null) return "—";

  const formatted = value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

  return `${value > 0 ? "+" : ""}${formatted}%`;
};

const signedBrl = (value: number) => {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";

  return `${sign}${brl.format(Math.abs(value))}`;
};

const isSelectable = (row: Row) => row.referencia != null && row.referencia > 0;

type Props = {
  rows: Row[];

  erro: string;

  pendentes: number;
};

export default function PrecosApp({ rows, erro, pendentes }: Props) {
  const [q, setQ] = useState("");

  const [marca, setMarca] = useState("");

  const [filtro, setFiltro] = useState("todos");

  const [ordem, setOrdem] = useState("maior");

  const [desconto, setDesconto] = useState(5);

  const [naoAumentar, setNaoAumentar] = useState(true);

  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const [confirming, setConfirming] = useState(false);

  const [sucesso, setSucesso] = useState("");

  const [erroDownload, setErroDownload] = useState("");

  const [enviandoAprovacao, setEnviandoAprovacao] = useState(false);

  const [pendingCount, setPendingCount] = useState(pendentes);

  const [listaCriada, setListaCriada] = useState<{
    id: string;
    codigo: string;
  } | null>(null);

  const [relatorioAberto, setRelatorioAberto] = useState(false);

  const [relatorioBusy, setRelatorioBusy] = useState(false);

  const [relatorioErro, setRelatorioErro] = useState("");

  const [aplicarPromocao, setAplicarPromocao] = useState(false);

  const [dataPromocaoInicio, setDataPromocaoInicio] = useState("");

  const [dataPromocaoFim, setDataPromocaoFim] = useState("");

  // Hoje no fuso local, usado como mínimo dos campos de data.
  const hoje = useMemo(() => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
  }, []);

  // PAGINAÇÃO ESTADO

  const [page, setPage] = useState(1);

  const [pageSize] = useState(20); // linhas por página

  // Quando o desconto for 0, desmarcar automaticamente a promoção

  useEffect(() => {
    if (desconto === 0) setAplicarPromocao(false);
  }, [desconto]);

  const selectAllRef = useRef<HTMLInputElement>(null);

  const confirmRef = useRef<HTMLButtonElement>(null);

  const comReferencia = useMemo(
    () => rows.filter((row) => isSelectable(row)),

    [rows],
  );

  // Lista única de marcas, derivada das linhas, para o filtro de marca

  const marcas = useMemo(() => {
    const set = new Set<string>();

    for (const row of rows) {
      const m = row.marca?.trim();

      if (m) set.add(m);
    }

    return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [rows]);

  const baratos = comReferencia.filter(
    (row) => row.diferencaPct != null && row.diferencaPct < 0,
  ).length;

  const caros = comReferencia.filter(
    (row) => row.diferencaPct != null && row.diferencaPct > 0,
  ).length;

  const sortedRows = useMemo(() => {
    const rowsCopy = [...rows];

    return rowsCopy.sort((a, b) => {
      const daVal = a.diferencaPct;

      const dbVal = b.diferencaPct;

      if (daVal == null && dbVal == null)
        return a.titulo.localeCompare(b.titulo, "pt-BR");

      if (daVal == null) return 1;

      if (dbVal == null) return -1;

      return ordem === "menor" ? daVal - dbVal : dbVal - daVal;
    });
  }, [rows, ordem]);

  const selectedRows = useMemo(
    () => rows.filter((row) => selected.has(row.id)),
    [rows, selected],
  );

  const trayLines = useMemo(
    () =>
      buildTrayLines(selectedRows, desconto, {
        naoAumentar,
        promocao: aplicarPromocao,
        dataInicioPromocao: aplicarPromocao ? dataPromocaoInicio : undefined,
        dataFimPromocao: aplicarPromocao ? dataPromocaoFim : undefined,
      }),

    [
      selectedRows,
      desconto,
      naoAumentar,
      aplicarPromocao,
      dataPromocaoInicio,
      dataPromocaoFim,
    ],
  );

  // Filtros aplicados sobre o catálogo ordenado (total)

  const filtrados = useMemo(() => {
    const term = q.trim().toLowerCase();

    const filtered = sortedRows.filter((row) => {
      if (
        term &&
        !`${row.titulo} ${row.id} ${offerIdToTrayId(row.id)}`
          .toLowerCase()
          .includes(term)
      ) {
        return false;
      }

      if (marca && row.marca !== marca) return false;

      if (
        filtro === "baratos" &&
        !(row.diferencaPct != null && row.diferencaPct < 0)
      )
        return false;

      if (
        filtro === "caros" &&
        !(row.diferencaPct != null && row.diferencaPct > 0)
      )
        return false;

      return true;
    });

    return filtered.sort((a, b) => {
      const da = a.diferencaPct;

      const db = b.diferencaPct;

      if (da == null && db == null)
        return a.titulo.localeCompare(b.titulo, "pt-BR");

      if (da == null) return 1;

      if (db == null) return -1;

      return ordem === "menor" ? da - db : db - da;
    });
  }, [sortedRows, q, marca, filtro, ordem]);

  const totalPages = Math.max(1, Math.ceil(filtrados.length / pageSize));
  const startIndex = (page - 1) * pageSize;

  // Visível = paginação sobre o filtrado

  const visibleRows = useMemo(() => {
    const start = (page - 1) * pageSize;

    return filtrados.slice(start, start + pageSize);
  }, [filtrados, page, pageSize]);

  // IDs de todos os produtos que passaram pelos filtros

  useEffect(() => {
    setPage(1);
  }, [q, marca, filtro, ordem]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const visibleIds = useMemo(
    () => new Set(filtrados.map((row) => row.id)),
    [filtrados],
  );

  const hiddenSelected = selectedRows.filter(
    (row) => !visibleIds.has(row.id),
  ).length;

  const selectableVisible = visibleRows.filter(isSelectable);

  const allVisibleSelected =
    selectableVisible.length > 0 &&
    selectableVisible.every((row) => selected.has(row.id));

  // Seleção do catálogo inteiro (respeitando os filtros atuais).
  const selectableFiltered = useMemo(
    () => filtrados.filter(isSelectable),
    [filtrados],
  );

  const allFilteredSelected =
    selectableFiltered.length > 0 &&
    selectableFiltered.every((row) => selected.has(row.id));

  const totalAtual = trayLines.reduce((sum, line) => sum + line.precoAtual, 0);

  const totalNovo = trayLines.reduce(
    (sum, line) => sum + line.precoSugerido,
    0,
  );

  const variacaoTotal = roundMoney(totalNovo - totalAtual);

  const linhasComPromocao = trayLines.filter((line) => line.promocao).length;

  const aumentos = trayLines.filter(
    (line) => line.precoSugerido > line.precoAtual,
  ).length;

  const reducoes = trayLines.filter(
    (line) => line.precoSugerido < line.precoAtual,
  ).length;

  const resumo =
    caros > 0
      ? `${caros} ${caros === 1 ? "produto está" : "produtos estão"} acima da referência do mercado. Selecione os que deseja reposicionar.`
      : comReferencia.length > 0
        ? "Nenhum produto está acima da referência do mercado."
        : "Nenhum produto com preço de referência foi encontrado.";

  useEffect(() => {
    if (selectAllRef.current) {
      // Lógica baseada na página visível, não no catálogo completo

      const pageSelectable = visibleRows.filter(isSelectable);

      const pageSelected = pageSelectable.filter((row) => selected.has(row.id));

      const allSelected =
        pageSelectable.length > 0 &&
        pageSelected.length === pageSelectable.length;

      const someSelected =
        pageSelectable.length > 0 &&
        pageSelected.length > 0 &&
        pageSelected.length < pageSelectable.length;

      selectAllRef.current.indeterminate = someSelected;

      selectAllRef.current.checked = allSelected;
    }
  }, [visibleRows, selected, isSelectable]);

  useEffect(() => {
    if (!confirming) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirming(false);
    };

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    document.addEventListener("keydown", onKeyDown);

    const timer = window.setTimeout(() => confirmRef.current?.focus(), 30);

    return () => {
      document.body.style.overflow = previousOverflow;

      document.removeEventListener("keydown", onKeyDown);

      window.clearTimeout(timer);
    };
  }, [confirming]);

  function toggleRow(id: string) {
    setSelected((current) => {
      const next = new Set(current);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  }

  function toggleAllVisible() {
    setSelected((current) => {
      const next = new Set(current);

      const pageSelectable = visibleRows.filter(isSelectable);

      if (allVisibleSelected) {
        for (const row of pageSelectable) next.delete(row.id);
      } else {
        for (const row of pageSelectable) next.add(row.id);
      }

      return next;
    });
  }

  /** Marca (ou desmarca) todos os produtos que passam pelos filtros, em todas as páginas. */
  function toggleAllFiltered() {
    setSelected((current) => {
      const next = new Set(current);

      if (allFilteredSelected) {
        for (const row of selectableFiltered) next.delete(row.id);
      } else {
        for (const row of selectableFiltered) next.add(row.id);
      }

      return next;
    });
  }

  function validarPromocao() {
    if (!aplicarPromocao) return true;

    if (!dataPromocaoInicio || !dataPromocaoFim) {
      setErroDownload("Informe a data inicial e a data final da promoção.");
      return false;
    }

    if (dataPromocaoFim < dataPromocaoInicio) {
      setErroDownload(
        "A data final da promoção deve ser posterior à data inicial.",
      );
      return false;
    }

    return true;
  }

  async function criarAprovacao() {
    if (selectedRows.length === 0 || enviandoAprovacao) return;

    if (!validarPromocao()) return;

    setEnviandoAprovacao(true);
    setErroDownload("");
    setListaCriada(null);

    try {
      const response = await fetch(
        new URL("/api/aprovacoes", window.location.origin),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ids: selectedRows.map((row) => row.id),
            descontoPct: desconto,
            naoAumentar,
            aplicarPromocao,
            dataPromocaoInicio: aplicarPromocao ? dataPromocaoInicio : null,
            dataPromocaoFim: aplicarPromocao ? dataPromocaoFim : null,
          }),
        },
      );

      if (!response.ok) {
        const text = await response.text();
        let message = text;
        try {
          const parsed = JSON.parse(text);
          message = parsed.error ?? text;
        } catch {
          // mantém texto original
        }
        throw new Error(message || "Não foi possível salvar a lista.");
      }

      const created = (await response.json()) as {
        id: string;
        codigo: string;
      };

      setListaCriada({ id: created.id, codigo: created.codigo });
      setSucesso(`${created.codigo} criada e aguardando aprovação.`);
      setPendingCount((current) => current + 1);
      setSelected(new Set());
      setConfirming(false);
    } catch (error: any) {
      setErroDownload(error?.message || "Não foi possível salvar a lista.");
    } finally {
      setEnviandoAprovacao(false);
    }
  }

  async function baixarRelatorio(
    tipo: "tray" | "precos",
    formato: "csv" | "xlsx",
  ) {
    if (selectedRows.length === 0) return;

    if (!validarPromocao()) {
      setRelatorioErro(
        "Informe as datas da promoção para gerar o relatório com a política atual.",
      );
      return;
    }

    setRelatorioBusy(true);
    setRelatorioErro("");
    setListaCriada(null);

    try {
      const response = await fetch(
        new URL("/api/relatorios", window.location.origin),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tipo,
            formato,
            ids: selectedRows.map((row) => row.id),
            descontoPct: desconto,
            naoAumentar,
            aplicarPromocao,
            dataPromocaoInicio: aplicarPromocao ? dataPromocaoInicio : null,
            dataPromocaoFim: aplicarPromocao ? dataPromocaoFim : null,
          }),
        },
      );

      await downloadResponse(response, `relatorio-${tipo}.${formato}`);
      setRelatorioAberto(false);
      setSucesso("Relatório gerado.");
    } catch (error: any) {
      setRelatorioErro(
        error?.message || "Não foi possível gerar o relatório.",
      );
    } finally {
      setRelatorioBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <TopBar pending={pendingCount} active="precos" />

      <div className={styles.titleRow}>
        <div>
          <h1 className={styles.h1}>Preços x Mercado</h1>

          <p className={styles.lede}>
            {erro
              ? "Não foi possível carregar os dados do Merchant Center."
              : resumo}
          </p>
        </div>
      </div>

      {erro ? (
        <section className={styles.errorPanel} role="alert">
          <strong>Falha ao buscar os dados.</strong>

          <pre className={styles.errorText}>{erro}</pre>

          <a className={styles.retry} href="/?atualizar=1">
            Tentar novamente
          </a>
        </section>
      ) : (
        <>
          <section className={styles.stats} aria-label="Resumo do catálogo">
            <div className={styles.stat}>
              <div className={styles.statLabel}>Produtos com referência</div>

              <div className={styles.statValue}>{comReferencia.length}</div>
            </div>

            <div className={styles.stat}>
              <div className={styles.statLabel}>Mais baratos que o mercado</div>

              <div className={styles.statValue}>{baratos}</div>
            </div>

            <div className={styles.stat}>
              <div className={styles.statLabel}>Mais caros que o mercado</div>

              <div className={styles.statValue}>{caros}</div>
            </div>
          </section>

          <section className={styles.policy} aria-labelledby="politica-preco">
            <div>
              <h2 id="politica-preco" className={styles.policyTitle}>
                Política de preço
              </h2>

              <p className={styles.policyText}>
                {naoAumentar
                  ? `Preço sugerido = menor valor entre o preço atual e a referência − ${desconto.toLocaleString(
                      "pt-BR",
                    )}%. Produtos já mais baratos não sobrem.`
                  : `Preço sugerido = referência do mercado − ${desconto.toLocaleString(
                      "pt-BR",
                    )}%. Revise os valores e aprove a seleção para gerar o arquivo.`}
              </p>
            </div>

            <div className={styles.policyControls}>
              <div className={styles.field}>
                <label htmlFor="desconto">Desconto sobre a referência</label>

                <div className={styles.inputWrap}>
                  <input
                    id="desconto"
                    type="number"
                    min={0}
                    max={99}
                    step={0.5}
                    value={desconto}
                    onChange={(event) => {
                      const next = Number(event.target.value.replace(",", "."));

                      const normalized = Math.round(next * 100) / 100;

                      setDesconto(
                        Number.isFinite(next)
                          ? Math.min(99, Math.max(0, normalized))
                          : 0,
                      );
                    }}
                  />

                  <span>%</span>
                </div>
              </div>

              <div
                className={styles.presets}
                role="group"
                aria-label="Descontos rápidos"
              >
                {[0, 3, 5, 10, 15].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`${styles.preset} ${desconto === value ? styles.presetActive : ""}`}
                    onClick={() => setDesconto(value)}
                    aria-pressed={desconto === value}
                  >
                    {value}%
                  </button>
                ))}
              </div>

              <label
                className={styles.toggle}
                title="Se o preço atual já estiver abaixo do sugerido, ele é mantido."
              >
                <input
                  type="checkbox"
                  checked={naoAumentar}
                  onChange={(event) => setNaoAumentar(event.target.checked)}
                />

                <span>Não aumentar preços</span>
              </label>

              <label
                className={styles.toggle}
                title="Aplicar desconto como promoção nas colunas do modelo Tray"
              >
                <input
                  type="checkbox"
                  checked={aplicarPromocao}
                  onChange={(event) => setAplicarPromocao(event.target.checked)}
                  disabled={desconto === 0}
                />

                <span>Aplicar como promoção</span>
              </label>

              {aplicarPromocao && (
                <div
                  className={styles.policyDateRow}
                  aria-label="Datas da promoção"
                >
                  <div className={styles.field}>
                    <label htmlFor="data-inicio">Data inicial</label>

                    <div className={styles.inputWrap}>
                      <input
                        id="data-inicio"
                        type="date"
                        value={dataPromocaoInicio}
                        onChange={(event) =>
                          setDataPromocaoInicio(event.target.value)
                        }
                        min={hoje}
                        required={false}
                      />
                    </div>
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="data-fim">Data final</label>

                    <div className={styles.inputWrap}>
                      <input
                        id="data-fim"
                        type="date"
                        value={dataPromocaoFim}
                        onChange={(event) =>
                          setDataPromocaoFim(event.target.value)
                        }
                        min={dataPromocaoInicio || hoje}
                        required={false}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className={styles.filters} aria-label="Filtros">
            <label className={styles.search}>
              <span className={styles.srOnly}>Buscar produto</span>

              <input
                className={styles.control}
                value={q}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Buscar por nome, ID Tray ou ID Google"
              />
            </label>

            <label>
              <span className={styles.srOnly}>Marca</span>

              <select
                className={styles.control}
                value={marca}
                onChange={(event) => setMarca(event.target.value)}
              >
                <option value="">Todas as marcas</option>

                {marcas.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className={styles.srOnly}>Diferença para o mercado</span>

              <select
                className={styles.control}
                value={filtro}
                onChange={(event) => setFiltro(event.target.value)}
              >
                <option value="todos">Todos</option>

                <option value="baratos">Só mais baratos que o mercado</option>

                <option value="caros">Só mais caros que o mercado</option>
              </select>
            </label>

            <label>
              <span className={styles.srOnly}>Ordenação</span>

              <select
                className={styles.control}
                value={ordem}
                onChange={(event) => setOrdem(event.target.value)}
              >
                <option value="maior">Mais caro primeiro</option>

                <option value="menor">Mais barato primeiro</option>
              </select>
            </label>
          </section>

          {sucesso && (
            <div className={styles.notice} role="status" aria-live="polite">
              <span>{sucesso}</span>

              {listaCriada && (
                <Link
                  className={styles.noticeLink}
                  href={`/aprovacoes/${listaCriada.id}`}
                >
                  Abrir {listaCriada.codigo}
                </Link>
              )}

              <button
                type="button"
                className={styles.noticeClose}
                onClick={() => {
                  setSucesso("");
                  setListaCriada(null);
                }}
                aria-label="Fechar aviso"
              >
                ×
              </button>
            </div>
          )}

          {selected.size > 0 && (
            <div className={styles.selectionBar}>
              <div>
                <div className={styles.selectionTitle}>
                  {selected.size}{" "}
                  {selected.size === 1
                    ? "item selecionado"
                    : "itens selecionados"}
                </div>

                <div className={styles.selectionSub}>
                  {trayLines.length}{" "}
                  {trayLines.length === 1 ? "produto" : "produtos"} no arquivo
                  {hiddenSelected > 0
                    ? ` · ${hiddenSelected} fora do filtro atual`
                    : ""}
                  {selectedRows.length !== trayLines.length
                    ? " · variações agrupadas pelo produto pai"
                    : ""}
                </div>
              </div>

              <div className={styles.selectionActions}>
                <button
                  type="button"
                  className={styles.ghost}
                  onClick={() => setSelected(new Set())}
                >
                  Limpar
                </button>

                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => {
                    setRelatorioErro("");
                    setRelatorioAberto(true);
                  }}
                  disabled={trayLines.length === 0}
                >
                  Baixar relatório
                </button>

                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => {
                    setErroDownload("");
                    setConfirming(true);
                  }}
                  disabled={trayLines.length === 0}
                >
                  Enviar para aprovação
                </button>
              </div>
            </div>
          )}

          {/* Contagem + paginação ficam no rodapé do painel (abaixo da tabela) */}

          <section className={styles.panel} aria-label="Produtos">
            <div className={styles.panelHeader}>
              <div>
                <div className={styles.panelTitle}>Produtos</div>

                <div className={styles.panelMeta}>
                  {filtrados.length} de {rows.length} produtos
                </div>
              </div>

              <div className={styles.headerActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={toggleAllFiltered}
                  disabled={selectableFiltered.length === 0}
                >
                  {allFilteredSelected
                    ? "Desmarcar todos"
                    : "Selecionar todos"}
                </button>

                <button
                  type="button"
                  className={styles.ghost}
                  onClick={toggleAllVisible}
                  disabled={filtrados.length === 0}
                >
                  {allVisibleSelected ? "Desmarcar página" : "Selecionar página"}
                </button>
              </div>
            </div>

            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={`${styles.th} ${styles.checkCell}`}>
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        disabled={selectableVisible.length === 0}
                        aria-label="Selecionar todos os produtos filtrados"
                      />
                    </th>

                    <th className={styles.th}>Produto</th>

                    <th className={`${styles.th} ${styles.colMarca}`}>Marca</th>

                    <th className={`${styles.th} ${styles.colNum}`}>
                      Seu preço
                    </th>

                    <th
                      className={`${styles.th} ${styles.colRef} ${styles.colNum}`}
                    >
                      Referência
                    </th>

                    <th
                      className={`${styles.th} ${styles.colDiff} ${styles.colNum}`}
                    >
                      Diferença
                    </th>

                    <th className={`${styles.th} ${styles.colNum}`}>
                      Preço sugerido
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {visibleRows.map((row) => {
                    const isSelected = selected.has(row.id);

                    const selectable = isSelectable(row);

                    const diferenca = row.diferencaPct;

                    const diffClass =
                      diferenca == null
                        ? styles.muted
                        : diferenca < 0
                          ? styles.positive
                          : diferenca > 0
                            ? styles.negative
                            : styles.muted;

                    const calculado =
                      selectable && row.referencia != null
                        ? suggestedPrice(row.referencia, desconto)
                        : null;

                    const sugerido =
                      calculado == null
                        ? null
                        : naoAumentar && row.preco != null
                          ? Math.min(row.preco, calculado)
                          : calculado;

                    const trayId = offerIdToTrayId(row.id);

                    const variacao = isVariationOffer(row.id);

                    return (
                      <tr
                        key={row.id}
                        className={`${styles.row} ${isSelected ? styles.rowSelected : ""}`}
                      >
                        <td className={`${styles.td} ${styles.checkCell}`}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={!selectable}
                            onChange={() => toggleRow(row.id)}
                            aria-label={`Selecionar ${row.titulo}`}
                            title={
                              selectable
                                ? undefined
                                : "Produto sem preço de referência no relatório."
                            }
                          />
                        </td>

                        <td className={styles.td}>
                          <div className={styles.productName}>{row.titulo}</div>

                          <div className={styles.productMeta}>
                            <span>Tray {trayId || "—"}</span>

                            {variacao && (
                              <span className={styles.tag}>variação</span>
                            )}

                            <span className={styles.dot}>·</span>

                            <span className={styles.muted}>{row.id}</span>
                          </div>
                        </td>

                        <td className={`${styles.td} ${styles.colMarca}`}>
                          {row.marca || "—"}
                        </td>

                        <td className={`${styles.td} ${styles.colNum}`}>
                          {brlText(row.preco)}
                        </td>

                        <td
                          className={`${styles.td} ${styles.colRef} ${styles.colNum}`}
                        >
                          {brlText(row.referencia)}
                        </td>

                        <td
                          className={`${styles.td} ${styles.colDiff} ${styles.colNum} ${diffClass}`}
                        >
                          {pctText(diferenca)}
                        </td>

                        <td className={`${styles.td} ${styles.colNum}`}>
                          {sugerido == null ? (
                            <span className={styles.muted}>—</span>
                          ) : (
                            <span className={styles.suggested}>
                              {brlText(sugerido)}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {filtrados.length === 0 && (
                    <tr>
                      <td className={styles.empty} colSpan={7}>
                        Nenhum produto encontrado com os filtros atuais.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className={styles.panelFooter}>
              <span className={styles.pageInfo}>
                Mostrando {filtrados.length === 0 ? 0 : startIndex + 1}–
                {Math.min(startIndex + pageSize, filtrados.length)} de{" "}
                {filtrados.length} produtos
              </span>

              {filtrados.length > pageSize && (
                <nav
                  className={styles.pagination}
                  aria-label="Navegação de páginas"
                >
                  <button
                    type="button"
                    className={styles.paginationButton}
                    onClick={() => setPage(page - 1)}
                    aria-label="Página anterior"
                    disabled={page <= 1}
                  >
                    ‹ Anterior
                  </button>

                  <span className={styles.paginationStatus} aria-live="polite">
                    Página <strong>{page}</strong> de {totalPages}
                  </span>

                  <button
                    type="button"
                    className={styles.paginationButton}
                    onClick={() => setPage(page + 1)}
                    aria-label="Próxima página"
                    disabled={page >= totalPages}
                  >
                    Próximo ›
                  </button>
                </nav>
              )}
            </div>
          </section>

          <div className={styles.panelFoot}>
            <span>
              O CSV segue o modelo <strong>modelo.xlsx</strong> da Tray. A
              referência do fornecedor fica vazia porque não vem do relatório do
              Google. Com{" "}
              <strong>Aplicar como promoção</strong>, a coluna “Preço de venda em
              reais” mantém o preço original do Google Merchant e “Preço com
              promoção” recebe o preço sugerido.
            </span>

            <span>Cache de 10 minutos.</span>
          </div>
        </>
      )}

      {confirming && (
        <div
          className={styles.overlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirming(false);
          }}
        >
          <div
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirmar-titulo"
          >
            <div className={styles.dialogHeader}>
              <div>
                <h2 id="confirmar-titulo" className={styles.dialogTitle}>
                  Enviar seleção para aprovação
                </h2>

                <p className={styles.dialogLede}>
                  {trayLines.length}{" "}
                  {trayLines.length === 1
                    ? "produto será salvo"
                    : "produtos serão salvos"}{" "}
                  como uma lista aguardando aprovação, com a política de{" "}
                  {desconto.toLocaleString("pt-BR")}% sobre a referência. O
                  arquivo oficial da Tray só é liberado depois da aprovação.
                </p>
              </div>

              <button
                type="button"
                className={styles.iconButton}
                onClick={() => setConfirming(false)}
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            <div className={styles.dialogBody}>
              <dl className={styles.summaryGrid}>
                <div className={styles.summaryCell}>
                  <dt className={styles.summaryLabel}>Produtos no arquivo</dt>

                  <dd className={styles.summaryValue}>{trayLines.length}</dd>
                </div>

                <div className={styles.summaryCell}>
                  <dt className={styles.summaryLabel}>Desconto aplicado</dt>

                  <dd className={styles.summaryValue}>
                    {desconto.toLocaleString("pt-BR")}%
                  </dd>
                </div>

                <div className={styles.summaryCell}>
                  <dt className={styles.summaryLabel}>Total hoje</dt>

                  <dd className={styles.summaryValue}>{brlText(totalAtual)}</dd>
                </div>

                <div className={styles.summaryCell}>
                  <dt className={styles.summaryLabel}>Total sugerido</dt>

                  <dd className={styles.summaryValue}>{brlText(totalNovo)}</dd>
                </div>

                <div className={styles.summaryCell}>
                  <dt className={styles.summaryLabel}>Variação total</dt>

                  <dd
                    className={`${styles.summaryValue} ${
                      variacaoTotal > 0
                        ? styles.negative
                        : variacaoTotal < 0
                          ? styles.positive
                          : styles.muted
                    }`}
                  >
                    {signedBrl(variacaoTotal)}
                  </dd>
                </div>

                <div className={styles.summaryCell}>
                  <dt className={styles.summaryLabel}>Aumentos / reduções</dt>

                  <dd className={styles.summaryValue}>
                    {aumentos} / {reducoes}
                  </dd>
                </div>
              </dl>

              {trayLines.length > 0 && (
                <div
                  className={styles.previewList}
                  aria-label="Prévia dos produtos"
                >
                  {trayLines.slice(0, 6).map((line) => (
                    <div key={line.codigo} className={styles.previewRow}>
                      <span className={styles.previewName}>
                        {line.nome || `Produto ${line.codigo}`}{" "}
                        <span className={styles.muted}>#{line.codigo}</span>
                      </span>

                      <span className={styles.previewPrices}>
                        {brlText(line.precoAtual)} →{" "}
                        <strong>{brlText(line.precoSugerido)}</strong>
                      </span>
                    </div>
                  ))}

                  {trayLines.length > 6 && (
                    <div className={styles.previewMore}>
                      + {trayLines.length - 6} produtos
                    </div>
                  )}
                </div>
              )}

              <div className={styles.dialogNote}>
                A lista salva guarda preço atual, preço de referência, preço
                sugerido e desconto de cada produto, agrupando variações pelo
                código do produto pai. Você poderá revisar, editar e aprovar a
                lista na tela <strong>Aprovações</strong>. O download do arquivo
                oficial só fica disponível depois da aprovação.
                {aplicarPromocao ? (
                  <>
                    {" "}
                    <strong>Promoção ativa:</strong> a coluna "Preço de venda em
                    reais" mantém o preço original do Google Merchant e a coluna
                    "Preço com promoção" recebe o preço sugerido
                    {dataPromocaoInicio && dataPromocaoFim
                      ? `, válido de ${dataPromocaoInicio
                          .split("-")
                          .reverse()
                          .join("/")} a ${dataPromocaoFim
                          .split("-")
                          .reverse()
                          .join("/")}`
                      : " (informe as datas inicial e final)"}
                    .
                    {linhasComPromocao < trayLines.length
                      ? ` ${linhasComPromocao} de ${trayLines.length} produtos têm preço sugerido menor que o atual e receberão a promoção; os demais seguem com o preço sugerido na coluna de venda.`
                      : ""}
                  </>
                ) : (
                  " Sem promoção, a coluna \"Preço de venda em reais\" recebe o preço sugerido e a coluna \"Preço com promoção\" fica vazia."
                )}
                {naoAumentar &&
                  " Produtos já abaixo do preço sugerido mantêm o valor atual."}
              </div>

              {erroDownload && (
                <div className={styles.errorInline} role="alert">
                  {erroDownload}
                </div>
              )}

              <div className={styles.dialogActions}>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => setConfirming(false)}
                  disabled={enviandoAprovacao}
                >
                  Voltar
                </button>

                <button
                  ref={confirmRef}
                  type="button"
                  className={styles.primary}
                  onClick={criarAprovacao}
                  disabled={enviandoAprovacao || trayLines.length === 0}
                >
                  {enviandoAprovacao
                    ? "Salvando..."
                    : "Salvar e aguardar aprovação"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <ReportDialog
        open={relatorioAberto}
        busy={relatorioBusy}
        error={relatorioErro}
        onClose={() => {
          if (!relatorioBusy) setRelatorioAberto(false);
        }}
        onDownload={baixarRelatorio}
      />
    </main>
  );
}