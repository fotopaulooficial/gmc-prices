import * as XLSX from "xlsx";

import {
  calcDifference,
  calcDiscount,
  type ApprovalItem,
  type ApprovalItemDraft,
} from "@/lib/aprovacoes";
import { formatDateBr, formatPricePtBr, roundMoney } from "@/lib/tray";

export const REPORT_HEADERS = [
  "Código da lista",
  "Status",
  "Versão",
  "Código do produto (ID)",
  "Nome do produto",
  "Marca",
  "ID(s) Google",
  "Preço atual",
  "Preço de referência",
  "Diferença para o mercado (%)",
  "Preço sugerido",
  "Desconto (%)",
  "Promoção",
  "Data inicial promoção",
  "Data final promoção",
  "Variações agrupadas",
] as const;

export type ReportRow = {
  codigoLista: string;
  status: string;
  versao: number | null;
  trayId: string;
  nome: string;
  marca: string;
  googleIds: string;
  precoAtual: number;
  precoReferencia: number;
  diferencaPct: number | null;
  precoSugerido: number;
  descontoPct: number;
  promocao: boolean;
  dataInicioPromocao: string | null;
  dataFimPromocao: string | null;
  variacoes: number;
};

export type ReportContext = {
  codigo?: string | null;
  status?: string | null;
  versao?: number | null;
};

type ReportItem = ApprovalItem | ApprovalItemDraft;

export function buildReportRows(
  items: ReportItem[],
  context: ReportContext = {},
): ReportRow[] {
  return items.map((item) => ({
    codigoLista: context.codigo ?? "",
    status: context.status ?? "",
    versao: context.versao ?? null,
    trayId: item.trayId,
    nome: item.nome,
    marca: item.marca,
    googleIds: item.ofertas.map((offer) => offer.googleId).join(" | "),
    precoAtual: roundMoney(item.precoAtual),
    precoReferencia: roundMoney(item.precoReferencia),
    diferencaPct:
      item.diferencaPct ?? calcDifference(item.precoAtual, item.precoReferencia),
    precoSugerido: roundMoney(item.precoSugerido),
    descontoPct:
      item.descontoPct ||
      calcDiscount(item.precoReferencia, item.precoSugerido),
    promocao: item.promocao,
    dataInicioPromocao: item.dataInicioPromocao,
    dataFimPromocao: item.dataFimPromocao,
    variacoes: Math.max(0, item.itensCount - 1),
  }));
}

const csvEscape = (value: unknown) => {
  const text = String(value ?? "");
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const pct = (value: number | null) =>
  value == null ? "" : value.toFixed(2).replace(".", ",");

export function buildReportCsv(rows: ReportRow[]): string {
  const header = REPORT_HEADERS.map(csvEscape).join(";");
  const body = rows.map((row) =>
    [
      row.codigoLista,
      row.status,
      row.versao ?? "",
      row.trayId,
      row.nome,
      row.marca,
      row.googleIds,
      formatPricePtBr(row.precoAtual),
      formatPricePtBr(row.precoReferencia),
      pct(row.diferencaPct),
      formatPricePtBr(row.precoSugerido),
      pct(row.descontoPct),
      row.promocao ? "Sim" : "Não",
      formatDateBr(row.dataInicioPromocao),
      formatDateBr(row.dataFimPromocao),
      row.variacoes,
    ]
      .map(csvEscape)
      .join(";"),
  );

  return "\uFEFF" + [header, ...body].join("\r\n") + "\r\n";
}

const excelDateSerial = (isoDate: string | null) => {
  if (!isoDate) return null;
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return null;
  return (Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86400000;
};

export function buildReportXlsx(rows: ReportRow[]): Buffer {
  const data: (string | number | null)[][] = [
    [...REPORT_HEADERS],
    ...rows.map((row) => [
      row.codigoLista,
      row.status,
      row.versao,
      row.trayId,
      row.nome,
      row.marca,
      row.googleIds,
      row.precoAtual,
      row.precoReferencia,
      row.diferencaPct,
      row.precoSugerido,
      row.descontoPct,
      row.promocao ? "Sim" : "Não",
      excelDateSerial(row.dataInicioPromocao),
      excelDateSerial(row.dataFimPromocao),
      row.variacoes,
    ]),
  ];

  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [
    { wch: 18 },
    { wch: 18 },
    { wch: 8 },
    { wch: 24 },
    { wch: 58 },
    { wch: 20 },
    { wch: 34 },
    { wch: 16 },
    { wch: 18 },
    { wch: 22 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 20 },
  ];

  for (let row = 1; row <= rows.length; row++) {
    for (const col of [7, 8, 10]) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell) {
        cell.t = "n";
        cell.z = "#,##0.00";
      }
    }

    for (const col of [9, 11]) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell) {
        cell.t = "n";
        cell.z = "0.00";
      }
    }

    for (const col of [13, 14]) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell) {
        cell.t = "n";
        cell.z = "dd/mm/yyyy";
      }
    }

    const variations = sheet[XLSX.utils.encode_cell({ r: row, c: 15 })];
    if (variations) {
      variations.t = "n";
      variations.z = "0";
    }
  }

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Relatório");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
