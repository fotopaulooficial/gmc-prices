import type { Row } from "@/lib/merchant";
import {
  clampDiscount,
  commonTitle,
  groupRows,
  roundMoney,
  type PriceOptions,
  type TrayLine,
} from "@/lib/tray";

export type ApprovalStatus = "PENDENTE" | "APROVADA" | "CANCELADA";

export const APPROVAL_STATUS_LABEL: Record<ApprovalStatus, string> = {
  PENDENTE: "Aguardando aprovação",
  APROVADA: "Aprovada",
  CANCELADA: "Cancelada",
};

export type OfferDetail = {
  googleId: string;
  titulo: string;
  marca: string;
  preco: number | null;
  referencia: number | null;
  diferencaPct: number | null;
  precoSugeridoCalculado: number;
  variacao: boolean;
};

export type ApprovalItemDraft = {
  trayId: string;
  nome: string;
  marca: string;
  precoAtual: number;
  precoReferencia: number;
  precoSugeridoOriginal: number;
  precoSugerido: number;
  descontoPct: number;
  diferencaPct: number | null;
  variacao: boolean;
  itensCount: number;
  promocao: boolean;
  precoPromocao: number | null;
  dataInicioPromocao: string | null;
  dataFimPromocao: string | null;
  editadoManualmente: boolean;
  ofertas: OfferDetail[];
};

export type ApprovalItem = ApprovalItemDraft & {
  id: string;
  ordem: number;
};

export type ApprovalSummary = {
  id: string;
  codigo: string;
  status: ApprovalStatus;
  versao: number;
  revisao: number;
  itens: number;
  variacoes: number;
  precoAtualTotal: number;
  precoSugeridoTotal: number;
  variacaoTotal: number;
  promocoes: number;
  aumentos: number;
  reducoes: number;
  descontoPct: number;
  naoAumentar: boolean;
  aplicarPromocao: boolean;
  dataInicioPromocao: string | null;
  dataFimPromocao: string | null;
  capturadoEm: string | null;
  criadoEm: string;
  criadoPor: string | null;
  atualizadoEm: string;
  aprovadoEm: string | null;
  aprovadoPor: string | null;
  reabertoEm: string | null;
  reabertoPor: string | null;
  canceladoEm: string | null;
  canceladoPor: string | null;
};

export type ApprovalEvent = {
  id: string;
  tipo: string;
  usuario: string | null;
  detalhes: unknown;
  criadoEm: string;
};

export type ApprovalVersionSummary = {
  versao: number;
  aprovadoEm: string;
  aprovadoPor: string | null;
};

export type ApprovalDetail = ApprovalSummary & {
  observacao: string | null;
  itensLista: ApprovalItem[];
  eventos: ApprovalEvent[];
  versoes: ApprovalVersionSummary[];
};

export type ApprovalPolicyInput = {
  descontoPct: number;
  naoAumentar: boolean;
  aplicarPromocao: boolean;
  dataInicioPromocao: string | null;
  dataFimPromocao: string | null;
};

export const roundPct = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export const roundDiffPct = (value: number) =>
  Math.round((value + Number.EPSILON) * 10) / 10;

export const calcDiscount = (reference: number, suggested: number) =>
  reference > 0 ? roundPct((1 - suggested / reference) * 100) : 0;

export const calcDifference = (current: number, reference: number) =>
  reference > 0 ? roundDiffPct(((current - reference) / reference) * 100) : null;

export const isApprovalStatus = (value: unknown): value is ApprovalStatus =>
  value === "PENDENTE" || value === "APROVADA" || value === "CANCELADA";

export const isoDate = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

export const policyFromItems = (
  aplicarPromocao: boolean,
  dataInicioPromocao: string | null,
  dataFimPromocao: string | null,
) => ({ aplicarPromocao, dataInicioPromocao, dataFimPromocao });

/**
 * Calcula o estado de promoção de um item após uma edição de preço.
 * A regra é a mesma do arquivo Tray: só promove quando o sugerido é menor
 * que o preço atual.
 */
export function applyItemPrice(
  item: Pick<
    ApprovalItem,
    | "precoAtual"
    | "precoReferencia"
    | "precoSugeridoOriginal"
    | "dataInicioPromocao"
    | "dataFimPromocao"
  >,
  precoSugerido: number,
  policy: {
    aplicarPromocao: boolean;
    dataInicioPromocao: string | null;
    dataFimPromocao: string | null;
  },
) {
  const suggested = roundMoney(precoSugerido);
  const promocao = policy.aplicarPromocao && suggested < item.precoAtual;

  return {
    precoSugerido: suggested,
    descontoPct: calcDiscount(item.precoReferencia, suggested),
    promocao,
    precoPromocao: promocao ? suggested : null,
    dataInicioPromocao: promocao ? policy.dataInicioPromocao : null,
    dataFimPromocao: promocao ? policy.dataFimPromocao : null,
    editadoManualmente: suggested !== roundMoney(item.precoSugeridoOriginal),
  };
}

/**
 * Monta os itens editáveis da aprovação a partir das ofertas do Merchant.
 * As variações são agrupadas pelo produto Tray; cada oferta fica detalhada.
 */
export function buildApprovalItems(
  rows: Row[],
  discountPct: number,
  options: PriceOptions = {},
): ApprovalItemDraft[] {
  const pct = clampDiscount(discountPct);
  const groups = groupRows(rows, pct, options);

  return groups.map((group) => {
    const precoAtual = roundMoney(group.precoAtual);
    const precoSugerido = roundMoney(group.precoSugerido);
    const precoReferencia = group.referencia ?? 0;
    const promocao = options.promocao === true && precoSugerido < precoAtual;
    const marca =
      group.ofertas.find((offer) => offer.marca?.trim())?.marca ?? "";

    return {
      trayId: group.codigo,
      nome: commonTitle(group.titles),
      marca,
      precoAtual,
      precoReferencia,
      precoSugeridoOriginal: precoSugerido,
      precoSugerido,
      descontoPct: calcDiscount(precoReferencia, precoSugerido),
      diferencaPct: calcDifference(precoAtual, precoReferencia),
      variacao: group.variacao,
      itensCount: group.itens,
      promocao,
      precoPromocao: promocao ? precoSugerido : null,
      dataInicioPromocao: promocao
        ? options.dataInicioPromocao ?? null
        : null,
      dataFimPromocao: promocao ? options.dataFimPromocao ?? null : null,
      editadoManualmente: false,
      ofertas: group.ofertas.map((offer) => ({
        googleId: offer.googleId,
        titulo: offer.titulo,
        marca: offer.marca,
        preco: offer.preco,
        referencia: offer.referencia,
        diferencaPct: offer.diferencaPct,
        precoSugeridoCalculado: offer.precoSugerido,
        variacao: offer.variacao,
      })),
    };
  });
}

/** Converte um item salvo para o formato aceito pelo gerador oficial da Tray. */
export function itemToTrayLine(item: ApprovalItem): TrayLine {
  const precoSugerido = roundMoney(item.precoSugerido);
  const precoAtual = roundMoney(item.precoAtual);
  const promocao = item.promocao && precoSugerido < precoAtual;

  return {
    codigo: item.trayId,
    nome: item.nome,
    precoAtual,
    precoSugerido,
    itens: item.itensCount,
    variacao: item.variacao,
    dataInicioPromocao: promocao ? item.dataInicioPromocao : null,
    dataFimPromocao: promocao ? item.dataFimPromocao : null,
    promocao,
    precoPromocao: promocao ? precoSugerido : null,
  };
}

export function validateItemsForApproval(
  items: ApprovalItem[],
  policy: {
    aplicarPromocao: boolean;
    dataInicioPromocao: string | null;
    dataFimPromocao: string | null;
  },
): string | null {
  if (items.length === 0) {
    return "A lista precisa ter ao menos um produto.";
  }

  for (const item of items) {
    if (!Number.isFinite(item.precoSugerido) || item.precoSugerido <= 0) {
      return `O preço sugerido de ${item.nome || item.trayId} é inválido.`;
    }
  }

  if (policy.aplicarPromocao) {
    if (!policy.dataInicioPromocao || !policy.dataFimPromocao) {
      return "Informe a data inicial e a data final da promoção.";
    }
    if (policy.dataFimPromocao < policy.dataInicioPromocao) {
      return "A data final da promoção deve ser posterior à data inicial.";
    }
  }

  return null;
}
