import * as XLSX from "xlsx";
import { TRAY_HEADERS, roundMoney, type TrayLine } from "@/lib/tray";

/**
 * Converte uma data ISO (yyyy-mm-dd) para o número de série do Excel,
 * sem deslocamento de fuso horário.
 */
const excelDateSerial = (isoDate: string | null) => {
  if (!isoDate) return null;
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return null;
  const utc = Date.UTC(year, month - 1, day);
  return (utc - Date.UTC(1899, 11, 30)) / 86400000;
};

/**
 * Gera uma planilha .xlsx com as 6 colunas do modelo Tray, na ordem:
 * Código do produto (ID), Nome do produto, Data inicial promoção,
 * Data final promoção, Preço com promoção, Preço de venda em reais.
 *
 * Sem promoção: "Preço de venda em reais" (F) recebe o preço sugerido e
 * "Preço com promoção" (E) fica vazio.
 * Com promoção: F mantém o preço original do Google Merchant e E recebe o
 * preço sugerido, junto das datas da promoção.
 */
export function buildTrayXlsx(lines: TrayLine[]): Buffer {
  const data: (string | number | null)[][] = [
    [...TRAY_HEADERS],
    ...lines.map((line) => [
      line.codigo,
      line.nome,
      excelDateSerial(line.dataInicioPromocao),
      excelDateSerial(line.dataFimPromocao),
      line.promocao && line.precoPromocao != null
        ? roundMoney(line.precoPromocao)
        : null,
      roundMoney(line.promocao ? line.precoAtual : line.precoSugerido),
    ]),
  ];

  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [
    { wch: 24 },
    { wch: 58 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
  ];

  for (let row = 1; row <= lines.length; row++) {
    for (const col of [4, 5]) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell) {
        cell.t = "n";
        cell.z = "#,##0.00";
      }
    }

    for (const col of [2, 3]) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
      if (cell) {
        cell.t = "n";
        cell.z = "dd/mm/yyyy";
      }
    }
  }

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Worksheet");

  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
