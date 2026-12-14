import type { Row } from "@/lib/merchant";

/**
 * Cabeçalho do modelo de importação da Tray, na ordem definida pelo usuário:
 * Código do produto (ID), Nome do produto, Data inicial promoção,
 * Data final promoção, Preço com promoção, Preço de venda em reais.
 */
export const TRAY_HEADERS = [
  "Código do produto (ID)",
  "Nome do produto",
  "Data inicial promoção",
  "Data final promoção",
  "Preço com promoção",
  "Preço de venda em reais",
] as const;

export type TrayLine = {
  /** ID numérico do produto na Tray. */
  codigo: string;
  nome: string;
  /** Preço atual na loja (para conferência na aprovação). */
  precoAtual: number;
  /** Preço que será gravado na coluna "Preço de venda em reais". */
  precoSugerido: number;
  /** Quantidade de ofertas do Google agrupadas nesta linha. */
  itens: number;
  /** true quando o ID do Google é de uma variação (ex.: pt~BR~667-365). */
  variacao: boolean;
  /** Data inicial da promoção no formato ISO (yyyy-mm-dd) ou null. */
  dataInicioPromocao: string | null;
  /** Data final da promoção no formato ISO (yyyy-mm-dd) ou null. */
  dataFimPromocao: string | null;
  /**
   * true quando a linha será exportada como promoção: a coluna
   * "Preço de venda em reais" mantém o preço original do Google e a coluna
   * "Preço com promoção" recebe o preço sugerido.
   */
  promocao: boolean;
  /** Valor gravado na coluna "Preço com promoção" (null quando não há promoção). */
  precoPromocao: number | null;
};

export const clampDiscount = (value: number) => {
  if (!Number.isFinite(value)) return 0;
  return Math.min(99, Math.max(0, Math.round(value * 100) / 100));
};

/** Arredonda para centavos, como a Tray espera. */
export const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/** Preço sugerido = referência menos o desconto informado. */
export const suggestedPrice = (reference: number, discountPct: number) =>
  roundMoney(reference * (1 - clampDiscount(discountPct) / 100));

/**
 * O ID do Google Merchant vem como "pt~BR~101" ou "pt~BR~667-365".
 * A Tray usa apenas o ID numérico do produto (101 / 667).
 */
export const offerIdToTrayId = (offerId: string): string => {
  const last = offerId.split("~").pop()?.trim() ?? "";
  const match = last.match(/^(\d+)(?:-\d+)?$/);
  return match?.[1] ?? "";
};

/** Verifica se o ID é de uma oferta de variação. */
export const isVariationOffer = (offerId: string): boolean => {
  const last = offerId.split("~").pop()?.trim() ?? "";
  return /^\d+-\d+$/.test(last);
};

/** Remove o sufixo de variação para não renomear o produto pai. */
export const productTitle = (row: Row) => {
  if (!isVariationOffer(row.id)) return row.titulo;
  const index = row.titulo.lastIndexOf(" - ");
  return index > 0 ? row.titulo.slice(0, index).trim() : row.titulo;
};

/** Maior prefixo comum, usado quando mais de uma variação cai no mesmo produto. */
export const commonTitle = (titles: string[]) => {
  if (titles.length === 1) return titles[0];
  let prefix = titles[0] ?? "";
  for (const title of titles.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < title.length && prefix[i] === title[i]) i++;
    prefix = prefix.slice(0, i);
  }
  const trimmed = prefix.replace(/[\s\-–—,;:/|]+$/u, "").trim();
  return trimmed.length >= 3 ? trimmed : titles[0] ?? "";
};

export type GroupOffer = {
  googleId: string;
  titulo: string;
  marca: string;
  preco: number | null;
  referencia: number | null;
  diferencaPct: number | null;
  precoSugerido: number;
  variacao: boolean;
};

export type TrayGroup = {
  codigo: string;
  titles: string[];
  precoAtual: number;
  precoSugerido: number;
  itens: number;
  variacao: boolean;
  /** Referência da oferta que determinou o menor preço sugerido do grupo. */
  referencia: number | null;
  ofertas: GroupOffer[];
};

export type PriceOptions = {
  naoAumentar?: boolean;
  promocao?: boolean;
  dataInicioPromocao?: string;
  dataFimPromocao?: string;
};

/**
 * Agrupa as ofertas do Merchant pelo código do produto na Tray.
 * É a base compartilhada entre o arquivo oficial e a tela de aprovação.
 */
export function groupRows(
  rows: Row[],
  discountPct: number,
  options: PriceOptions = {}
): TrayGroup[] {
  const pct = clampDiscount(discountPct);
  const groups = new Map<string, TrayGroup>();

  for (const row of rows) {
    const codigo = offerIdToTrayId(row.id);
    if (!codigo) continue;

    const precoAtual = row.preco ?? 0;
    const calculado =
      row.referencia != null && row.referencia > 0
        ? suggestedPrice(row.referencia, pct)
        : precoAtual;
    // Proteção opcional: nunca sobe o preço de quem já está abaixo do sugerido.
    const precoSugerido =
      options.naoAumentar && row.preco != null
        ? Math.min(precoAtual, calculado)
        : calculado;
    const title = productTitle(row);
    const variacao = isVariationOffer(row.id);
    const offer: GroupOffer = {
      googleId: row.id,
      titulo: row.titulo,
      marca: row.marca,
      preco: row.preco,
      referencia: row.referencia,
      diferencaPct: row.diferencaPct,
      precoSugerido: roundMoney(precoSugerido),
      variacao,
    };
    const current = groups.get(codigo);

    if (current) {
      current.titles.push(title);
      current.precoAtual = Math.min(current.precoAtual, precoAtual);
      current.precoSugerido = Math.min(current.precoSugerido, precoSugerido);
      current.itens += 1;
      current.variacao = current.variacao || variacao;
      current.ofertas.push(offer);
    } else {
      groups.set(codigo, {
        codigo,
        titles: [title],
        precoAtual,
        precoSugerido,
        itens: 1,
        variacao,
        referencia: null,
        ofertas: [offer],
      });
    }
  }

  return Array.from(groups.values()).map((group) => {
    const bestOffer = group.ofertas.reduce<GroupOffer | null>((best, offer) => {
      if (!best) return offer;
      if (offer.precoSugerido !== best.precoSugerido) {
        return offer.precoSugerido < best.precoSugerido ? offer : best;
      }
      const offerPreco = offer.preco ?? 0;
      const bestPreco = best.preco ?? 0;
      if (offerPreco !== bestPreco) return offerPreco < bestPreco ? offer : best;
      return offer.googleId.localeCompare(best.googleId) < 0 ? offer : best;
    }, null);

    return {
      ...group,
      precoSugerido: roundMoney(group.precoSugerido),
      precoAtual: roundMoney(group.precoAtual),
      referencia:
        bestOffer?.referencia != null && bestOffer.referencia > 0
          ? bestOffer.referencia
          : null,
    };
  });
}

/**
 * Monta as linhas do modelo Tray a partir das ofertas do Merchant.
 * Variações do mesmo produto são agrupadas em uma única linha, usando o
 * menor preço sugerido do grupo (o preço da Tray acompanha a variação mais barata).
 */
export function buildTrayLines(
  rows: Row[],
  discountPct: number,
  options: PriceOptions = {}
): TrayLine[] {
  const groups = groupRows(rows, discountPct, options);

  return groups.map((group) => {
    const precoSugerido = roundMoney(group.precoSugerido);
    const precoAtual = roundMoney(group.precoAtual);
    // Só gera promoção quando o preço sugerido é realmente menor que o preço
    // de venda atual; caso contrário a Tray recusaria a promoção.
    const promocao = options.promocao === true && precoSugerido < precoAtual;
    const dataInicio = promocao ? options.dataInicioPromocao ?? null : null;
    const dataFim = promocao ? options.dataFimPromocao ?? null : null;

    return {
      codigo: group.codigo,
      nome: commonTitle(group.titles),
      precoAtual,
      precoSugerido,
      itens: group.itens,
      variacao: group.variacao,
      dataInicioPromocao: dataInicio,
      dataFimPromocao: dataFim,
      promocao,
      precoPromocao: promocao ? precoSugerido : null,
    };
  });
};

const csvEscape = (value: unknown) => {
  const text = String(value ?? "");
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Preço no formato do Excel em português: 1234,56 */
export const formatPricePtBr = (value: number) =>
  roundMoney(value).toFixed(2).replace(".", ",");

/** Data ISO (yyyy-mm-dd) no formato brasileiro usado pelo modelo Tray: 31/12/2026 */
export const formatDateBr = (isoDate: string | null) => {
  if (!isoDate) return "";
  const [year, month, day] = isoDate.split("-");
  return year && month && day ? `${day}/${month}/${year}` : "";
};

/**
 * Gera o CSV com exatamente as 6 colunas do modelo Tray, na ordem:
 * Código do produto (ID); Nome do produto; Data inicial promoção;
 * Data final promoção; Preço com promoção; Preço de venda em reais.
 * Separador ";" e BOM UTF-8 para o Excel em português abrir os acentos.
 *
 * Sem promoção: a coluna "Preço de venda em reais" recebe o preço sugerido e
 * a coluna "Preço com promoção" fica vazia.
 * Com promoção: a coluna "Preço de venda em reais" mantém o preço original do
 * Google Merchant e a coluna "Preço com promoção" recebe o preço sugerido.
 */
export function buildTrayCsv(lines: TrayLine[]): string {
  const header = TRAY_HEADERS.map(csvEscape).join(";");
  const body = lines.map((line) => {
    const precoVenda = line.promocao ? line.precoAtual : line.precoSugerido;
    const precoPromocao =
      line.promocao && line.precoPromocao != null
        ? formatPricePtBr(line.precoPromocao)
        : "";
    return [
      line.codigo,
      line.nome,
      formatDateBr(line.dataInicioPromocao),
      formatDateBr(line.dataFimPromocao),
      precoPromocao,
      formatPricePtBr(precoVenda),
    ]
      .map(csvEscape)
      .join(";");
  });

  return "\uFEFF" + [header, ...body].join("\r\n") + "\r\n";
}