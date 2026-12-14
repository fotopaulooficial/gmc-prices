"use client";

import { useEffect, useState } from "react";

import styles from "../precos.module.css";

type ReportTipo = "tray" | "precos";
type ReportFormato = "csv" | "xlsx";

type Props = {
  open: boolean;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onDownload: (tipo: ReportTipo, formato: ReportFormato) => void | Promise<void>;
};

export default function ReportDialog({
  open,
  busy,
  error,
  onClose,
  onDownload,
}: Props) {
  const [tipo, setTipo] = useState<ReportTipo>("precos");
  const [formato, setFormato] = useState<ReportFormato>("xlsx");

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="relatorio-titulo"
      >
        <div className={styles.dialogHeader}>
          <div>
            <h2 id="relatorio-titulo" className={styles.dialogTitle}>
              Baixar relatório
            </h2>
            <p className={styles.dialogLede}>
              Escolha o tipo de relatório e o formato do arquivo.
            </p>
          </div>

          <button
            type="button"
            className={styles.iconButton}
            onClick={onClose}
            disabled={busy}
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        <div className={styles.dialogBody}>
          <div className={styles.formRow}>
            <label className={styles.formField}>
              <span>Tipo de relatório</span>
              <select
                className={styles.control}
                value={tipo}
                onChange={(event) => setTipo(event.target.value as ReportTipo)}
                disabled={busy}
              >
                <option value="precos">Relatório de preços detalhado</option>
                <option value="tray">Modelo Tray (6 colunas)</option>
              </select>
            </label>

            <label className={styles.formField}>
              <span>Formato</span>
              <select
                className={styles.control}
                value={formato}
                onChange={(event) =>
                  setFormato(event.target.value as ReportFormato)
                }
                disabled={busy}
              >
                <option value="xlsx">XLSX</option>
                <option value="csv">CSV</option>
              </select>
            </label>
          </div>

          <div className={styles.dialogNote}>
            <strong>Relatório de preços:</strong> inclui preço atual, referência,
            diferença para o mercado, preço sugerido e desconto.{" "}
            <strong>Modelo Tray:</strong> mantém as 6 colunas usadas na
            importação da Tray. O relatório não altera o status da lista.
          </div>

          {error && (
            <div className={styles.errorInline} role="alert">
              {error}
            </div>
          )}

          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={onClose}
              disabled={busy}
            >
              Cancelar
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={() => onDownload(tipo, formato)}
              disabled={busy}
            >
              {busy ? "Gerando..." : "Baixar relatório"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
