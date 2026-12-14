import type { PoolClient } from "pg";

import { getPool, query, withTransaction } from "@/lib/db";
import {
  applyItemPrice,
  calcDifference,
  calcDiscount,
  isApprovalStatus,
  itemToTrayLine,
  validateItemsForApproval,
  type ApprovalDetail,
  type ApprovalEvent,
  type ApprovalItem,
  type ApprovalItemDraft,
  type ApprovalPolicyInput,
  type ApprovalStatus,
  type ApprovalSummary,
  type ApprovalVersionSummary,
  type OfferDetail,
} from "@/lib/aprovacoes";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isUuid = (value: string) => UUID_RE.test(value);

export class ApprovalStoreError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ApprovalStoreError";
    this.status = status;
  }
}

type HeaderRow = {
  id: string;
  codigo: string;
  status: string;
  versao: number;
  revisao: number;
  desconto_pct: string | number;
  nao_aumentar: boolean;
  aplicar_promocao: boolean;
  data_inicio_promocao: string | Date | null;
  data_fim_promocao: string | Date | null;
  observacao: string | null;
  capturado_em: string | Date | null;
  criado_em: string | Date;
  criado_por: string | null;
  atualizado_em: string | Date;
  aprovado_em: string | Date | null;
  aprovado_por: string | null;
  reaberto_em: string | Date | null;
  reaberto_por: string | null;
  cancelado_em: string | Date | null;
  cancelado_por: string | null;
  itens?: number | string;
  variacoes?: number | string;
  preco_atual_total?: string | number;
  preco_sugerido_total?: string | number;
  promocoes?: number | string;
  aumentos?: number | string;
  reducoes?: number | string;
};

type ItemRow = {
  id: string;
  ordem: number;
  tray_id: string;
  nome: string;
  marca: string;
  preco_atual: string | number;
  preco_referencia: string | number;
  preco_sugerido_original: string | number;
  preco_sugerido: string | number;
  desconto_pct: string | number;
  diferenca_pct: string | number | null;
  variacao: boolean;
  itens_count: number;
  promocao: boolean;
  preco_promocao: string | number | null;
  data_inicio_promocao: string | Date | null;
  data_fim_promocao: string | Date | null;
  editado_manualmente: boolean;
};

type OfferRow = {
  item_id: string;
  google_id: string;
  titulo: string;
  marca: string;
  preco: string | number | null;
  referencia: string | number | null;
  diferenca_pct: string | number | null;
  preco_sugerido_calculado: string | number | null;
  variacao: boolean;
};

type EventRow = {
  id: string | number;
  tipo: string;
  usuario: string | null;
  detalhes: unknown;
  criado_em: string | Date;
};

type VersionRow = {
  versao: number;
  aprovado_em: string | Date;
  aprovado_por: string | null;
};

const num = (value: unknown, fallback = 0) => {
  if (value == null) return fallback;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const numOrNull = (value: unknown) =>
  value == null ? null : num(value);

const dateOnly = (value: unknown): string | null => {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
};

const iso = (value: unknown): string | null => {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
};

const statusOf = (value: string): ApprovalStatus =>
  isApprovalStatus(value) ? value : "PENDENTE";

const SUMMARY_SELECT = `
  SELECT
    l.*,
    coalesce(count(i.id), 0)::int AS itens,
    coalesce(sum(greatest(i.itens_count - 1, 0)), 0)::int AS variacoes,
    coalesce(sum(i.preco_atual), 0) AS preco_atual_total,
    coalesce(sum(i.preco_sugerido), 0) AS preco_sugerido_total,
    coalesce(count(i.id) FILTER (WHERE i.promocao), 0)::int AS promocoes,
    coalesce(count(i.id) FILTER (WHERE i.preco_sugerido > i.preco_atual), 0)::int AS aumentos,
    coalesce(count(i.id) FILTER (WHERE i.preco_sugerido < i.preco_atual), 0)::int AS reducoes
  FROM listas_aprovacao l
  LEFT JOIN itens_lista i ON i.lista_id = l.id
`;

function mapSummary(row: HeaderRow): ApprovalSummary {
  const totalAtual = num(row.preco_atual_total);
  const totalSugerido = num(row.preco_sugerido_total);

  return {
    id: row.id,
    codigo: row.codigo,
    status: statusOf(row.status),
    versao: num(row.versao, 1),
    revisao: num(row.revisao, 1),
    itens: num(row.itens),
    variacoes: num(row.variacoes),
    precoAtualTotal: totalAtual,
    precoSugeridoTotal: totalSugerido,
    variacaoTotal:
      Math.round((totalSugerido - totalAtual + Number.EPSILON) * 100) / 100,
    promocoes: num(row.promocoes),
    aumentos: num(row.aumentos),
    reducoes: num(row.reducoes),
    descontoPct: num(row.desconto_pct),
    naoAumentar: row.nao_aumentar,
    aplicarPromocao: row.aplicar_promocao,
    dataInicioPromocao: dateOnly(row.data_inicio_promocao),
    dataFimPromocao: dateOnly(row.data_fim_promocao),
    capturadoEm: iso(row.capturado_em),
    criadoEm: iso(row.criado_em) ?? new Date().toISOString(),
    criadoPor: row.criado_por,
    atualizadoEm: iso(row.atualizado_em) ?? new Date().toISOString(),
    aprovadoEm: iso(row.aprovado_em),
    aprovadoPor: row.aprovado_por,
    reabertoEm: iso(row.reaberto_em),
    reabertoPor: row.reaberto_por,
    canceladoEm: iso(row.cancelado_em),
    canceladoPor: row.cancelado_por,
  };
}

function mapItem(row: ItemRow): ApprovalItem {
  return {
    id: row.id,
    ordem: num(row.ordem),
    trayId: row.tray_id,
    nome: row.nome,
    marca: row.marca ?? "",
    precoAtual: num(row.preco_atual),
    precoReferencia: num(row.preco_referencia),
    precoSugeridoOriginal: num(row.preco_sugerido_original),
    precoSugerido: num(row.preco_sugerido),
    descontoPct: num(row.desconto_pct),
    diferencaPct: numOrNull(row.diferenca_pct),
    variacao: row.variacao,
    itensCount: num(row.itens_count, 1),
    promocao: row.promocao,
    precoPromocao: numOrNull(row.preco_promocao),
    dataInicioPromocao: dateOnly(row.data_inicio_promocao),
    dataFimPromocao: dateOnly(row.data_fim_promocao),
    editadoManualmente: row.editado_manualmente,
    ofertas: [],
  };
}

function mapOffer(row: OfferRow): OfferDetail {
  return {
    googleId: row.google_id,
    titulo: row.titulo,
    marca: row.marca ?? "",
    preco: numOrNull(row.preco),
    referencia: numOrNull(row.referencia),
    diferencaPct: numOrNull(row.diferenca_pct),
    precoSugeridoCalculado: num(row.preco_sugerido_calculado),
    variacao: row.variacao,
  };
}

async function insertItems(
  client: PoolClient,
  listaId: string,
  items: ApprovalItemDraft[],
) {
  const payload = items.map((item, index) => ({
    ordem: index + 1,
    tray_id: item.trayId,
    nome: item.nome,
    marca: item.marca,
    preco_atual: item.precoAtual,
    preco_referencia: item.precoReferencia,
    preco_sugerido_original: item.precoSugeridoOriginal,
    preco_sugerido: item.precoSugerido,
    desconto_pct: item.descontoPct,
    diferenca_pct: item.diferencaPct,
    variacao: item.variacao,
    itens_count: item.itensCount,
    promocao: item.promocao,
    preco_promocao: item.precoPromocao,
    data_inicio_promocao: item.dataInicioPromocao,
    data_fim_promocao: item.dataFimPromocao,
    editado_manualmente: item.editadoManualmente,
  }));

  const inserted = await client.query<{ id: string; tray_id: string }>(
    `
      WITH data AS (
        SELECT * FROM jsonb_to_recordset($2::jsonb) AS x(
          ordem integer,
          tray_id text,
          nome text,
          marca text,
          preco_atual numeric,
          preco_referencia numeric,
          preco_sugerido_original numeric,
          preco_sugerido numeric,
          desconto_pct numeric,
          diferenca_pct numeric,
          variacao boolean,
          itens_count integer,
          promocao boolean,
          preco_promocao numeric,
          data_inicio_promocao date,
          data_fim_promocao date,
          editado_manualmente boolean
        )
      )
      INSERT INTO itens_lista (
        lista_id, ordem, tray_id, nome, marca, preco_atual, preco_referencia,
        preco_sugerido_original, preco_sugerido, desconto_pct, diferenca_pct,
        variacao, itens_count, promocao, preco_promocao, data_inicio_promocao,
        data_fim_promocao, editado_manualmente
      )
      SELECT $1::uuid, d.*
      FROM data d
      ORDER BY d.ordem
      RETURNING id, tray_id
    `,
    [listaId, JSON.stringify(payload)],
  );

  return new Map(inserted.rows.map((row) => [row.tray_id, row.id]));
}

async function insertOffers(
  client: PoolClient,
  items: ApprovalItemDraft[],
  itemIds: Map<string, string>,
) {
  const payload: Record<string, unknown>[] = [];

  for (const item of items) {
    const itemId = itemIds.get(item.trayId);
    if (!itemId) continue;

    for (const offer of item.ofertas) {
      payload.push({
        item_id: itemId,
        google_id: offer.googleId,
        titulo: offer.titulo,
        marca: offer.marca,
        preco: offer.preco,
        referencia: offer.referencia,
        diferenca_pct: offer.diferencaPct,
        preco_sugerido_calculado: offer.precoSugeridoCalculado,
        variacao: offer.variacao,
      });
    }
  }

  if (payload.length === 0) return;

  await client.query(
    `
      WITH data AS (
        SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
          item_id uuid,
          google_id text,
          titulo text,
          marca text,
          preco numeric,
          referencia numeric,
          diferenca_pct numeric,
          preco_sugerido_calculado numeric,
          variacao boolean
        )
      )
      INSERT INTO ofertas_lista (
        item_id, google_id, titulo, marca, preco, referencia,
        diferenca_pct, preco_sugerido_calculado, variacao
      )
      SELECT
        d.item_id, d.google_id, d.titulo, d.marca, d.preco, d.referencia,
        d.diferenca_pct, d.preco_sugerido_calculado, d.variacao
      FROM data d
    `,
    [JSON.stringify(payload)],
  );
}

async function logEvent(
  client: PoolClient,
  listaId: string,
  tipo: string,
  usuario: string | null,
  detalhes?: unknown,
) {
  await client.query(
    `
      INSERT INTO eventos_lista (lista_id, tipo, usuario, detalhes)
      VALUES ($1, $2, $3, $4::jsonb)
    `,
    [listaId, tipo, usuario, detalhes == null ? null : JSON.stringify(detalhes)],
  );
}

export async function createApproval(input: {
  items: ApprovalItemDraft[];
  policy: ApprovalPolicyInput;
  observacao: string | null;
  capturadoEm: Date;
  user: string | null;
}): Promise<ApprovalDetail> {
  if (input.items.length === 0) {
    throw new ApprovalStoreError("A lista precisa ter ao menos um produto.");
  }

  const id = await withTransaction(async (client) => {
    const header = await client.query<{ id: string }>(
      `
        WITH n AS (
          SELECT nextval(pg_get_serial_sequence('listas_aprovacao', 'numero')) AS numero
        )
        INSERT INTO listas_aprovacao (
          numero, codigo, desconto_pct, nao_aumentar, aplicar_promocao,
          data_inicio_promocao, data_fim_promocao, observacao, capturado_em,
          criado_por
        )
        SELECT
          n.numero,
          'APV-' || to_char(now(), 'YYYY') || '-' || lpad(n.numero::text, 6, '0'),
          $1, $2, $3, $4::date, $5::date, $6, $7, $8
        FROM n
        RETURNING id
      `,
      [
        input.policy.descontoPct,
        input.policy.naoAumentar,
        input.policy.aplicarPromocao,
        input.policy.dataInicioPromocao,
        input.policy.dataFimPromocao,
        input.observacao,
        input.capturadoEm,
        input.user,
      ],
    );

    const listaId = header.rows[0].id;
    const itemIds = await insertItems(client, listaId, input.items);
    await insertOffers(client, input.items, itemIds);
    await logEvent(client, listaId, "CRIACAO", input.user, {
      itens: input.items.length,
      descontoPct: input.policy.descontoPct,
    });

    return listaId;
  });

  const approval = await getApproval(id);
  if (!approval) {
    throw new ApprovalStoreError("Não foi possível carregar a lista criada.", 500);
  }

  return approval;
}

export async function listApprovals(
  status?: ApprovalStatus | null,
): Promise<ApprovalSummary[]> {
  const result = await query<HeaderRow>(
    `${SUMMARY_SELECT}
     WHERE ($1::text IS NULL OR l.status = $1)
     GROUP BY l.id
     ORDER BY l.criado_em DESC`,
    [status ?? null],
  );

  return result.rows.map(mapSummary);
}

export async function getApprovalCounts() {
  const result = await query<{ status: string; total: number | string }>(
    `SELECT status, count(*)::int AS total
     FROM listas_aprovacao
     GROUP BY status`,
  );

  const counts = { PENDENTE: 0, APROVADA: 0, CANCELADA: 0 };

  for (const row of result.rows) {
    if (isApprovalStatus(row.status)) {
      counts[row.status] = num(row.total);
    }
  }

  return counts;
}

export async function getApproval(id: string): Promise<ApprovalDetail | null> {
  if (!isUuid(id)) return null;

  const header = await query<HeaderRow>(
    `${SUMMARY_SELECT}
     WHERE l.id = $1
     GROUP BY l.id`,
    [id],
  );

  if (!header.rows[0]) return null;

  const [itemsResult, offersResult, eventsResult, versionsResult] =
    await Promise.all([
      query<ItemRow>(
        `SELECT * FROM itens_lista WHERE lista_id = $1 ORDER BY ordem`,
        [id],
      ),
      query<OfferRow>(
        `SELECT o.*
         FROM ofertas_lista o
         JOIN itens_lista i ON i.id = o.item_id
         WHERE i.lista_id = $1
         ORDER BY o.google_id`,
        [id],
      ),
      query<EventRow>(
        `SELECT id, tipo, usuario, detalhes, criado_em
         FROM eventos_lista
         WHERE lista_id = $1
         ORDER BY criado_em DESC
         LIMIT 100`,
        [id],
      ),
      query<VersionRow>(
        `SELECT versao, aprovado_em, aprovado_por
         FROM versoes_lista
         WHERE lista_id = $1
         ORDER BY versao DESC`,
        [id],
      ),
    ]);

  const offersByItem = new Map<string, OfferDetail[]>();

  for (const row of offersResult.rows) {
    const list = offersByItem.get(row.item_id) ?? [];
    list.push(mapOffer(row));
    offersByItem.set(row.item_id, list);
  }

  const items = itemsResult.rows.map((row) => ({
    ...mapItem(row),
    ofertas: offersByItem.get(row.id) ?? [],
  }));

  const events: ApprovalEvent[] = eventsResult.rows.map((row) => ({
    id: String(row.id),
    tipo: row.tipo,
    usuario: row.usuario,
    detalhes: row.detalhes,
    criadoEm: iso(row.criado_em) ?? new Date().toISOString(),
  }));

  const versoes: ApprovalVersionSummary[] = versionsResult.rows.map((row) => ({
    versao: num(row.versao),
    aprovadoEm: iso(row.aprovado_em) ?? new Date().toISOString(),
    aprovadoPor: row.aprovado_por,
  }));

  return {
    ...mapSummary(header.rows[0]),
    observacao: header.rows[0].observacao,
    itensLista: items,
    eventos: events,
    versoes,
  };
}

export async function listVersions(
  id: string,
): Promise<ApprovalVersionSummary[]> {
  if (!isUuid(id)) return [];

  const result = await query<VersionRow>(
    `SELECT versao, aprovado_em, aprovado_por
     FROM versoes_lista
     WHERE lista_id = $1
     ORDER BY versao DESC`,
    [id],
  );

  return result.rows.map((row) => ({
    versao: num(row.versao),
    aprovadoEm: iso(row.aprovado_em) ?? new Date().toISOString(),
    aprovadoPor: row.aprovado_por,
  }));
}

export type UpdateApprovalInput = {
  revisao: number;
  aplicarPromocao: boolean;
  dataInicioPromocao: string | null;
  dataFimPromocao: string | null;
  observacao: string | null;
  alteracoes: { id: string; precoSugerido: number }[];
  remover: string[];
};

export async function updateApproval(
  id: string,
  input: UpdateApprovalInput,
  user: string | null,
): Promise<ApprovalDetail> {
  if (!isUuid(id)) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }

  await withTransaction(async (client) => {
    const header = await client.query<HeaderRow>(
      `SELECT * FROM listas_aprovacao WHERE id = $1 FOR UPDATE`,
      [id],
    );

    if (!header.rows[0]) {
      throw new ApprovalStoreError("Lista não encontrada.", 404);
    }

    const current = header.rows[0];

    if (current.status !== "PENDENTE") {
      throw new ApprovalStoreError(
        "Somente listas aguardando aprovação podem ser editadas.",
        409,
      );
    }

    if (num(current.revisao) !== num(input.revisao)) {
      throw new ApprovalStoreError(
        "A lista foi alterada por outro usuário. Recarregue e tente novamente.",
        409,
      );
    }

    const itemsResult = await client.query<ItemRow>(
      `SELECT * FROM itens_lista WHERE lista_id = $1 ORDER BY ordem`,
      [id],
    );

    const items = itemsResult.rows.map(mapItem);
    const byId = new Map(items.map((item) => [item.id, item]));
    const remove = new Set(input.remover);
    const changes = new Map(
      input.alteracoes.map((change) => [change.id, change.precoSugerido]),
    );

    for (const removal of remove) {
      if (!byId.has(removal)) {
        throw new ApprovalStoreError(
          "Um dos itens removidos não pertence a esta lista.",
          400,
        );
      }
    }

    for (const change of input.alteracoes) {
      if (!byId.has(change.id)) {
        throw new ApprovalStoreError(
          "Um dos itens alterados não pertence a esta lista.",
          400,
        );
      }
      if (!Number.isFinite(change.precoSugerido) || change.precoSugerido <= 0) {
        throw new ApprovalStoreError(
          "O preço sugerido deve ser maior que zero.",
          400,
        );
      }
    }

    const policy = {
      aplicarPromocao: input.aplicarPromocao,
      dataInicioPromocao: input.dataInicioPromocao,
      dataFimPromocao: input.dataFimPromocao,
    };

    const remaining = items
      .filter((item) => !remove.has(item.id))
      .map((item) => {
        const price = changes.get(item.id) ?? item.precoSugerido;
        return {
          ...item,
          ...applyItemPrice(item, price, policy),
        };
      });

    const validation = validateItemsForApproval(remaining, policy);
    if (validation) {
      throw new ApprovalStoreError(validation, 400);
    }

    if (input.remover.length > 0) {
      await client.query(
        `DELETE FROM itens_lista WHERE lista_id = $1 AND id = ANY($2::uuid[])`,
        [id, input.remover],
      );
    }

    const updatePayload = remaining.map((item) => ({
      id: item.id,
      preco_sugerido: item.precoSugerido,
      desconto_pct: item.descontoPct,
      promocao: item.promocao,
      preco_promocao: item.precoPromocao,
      data_inicio_promocao: item.dataInicioPromocao,
      data_fim_promocao: item.dataFimPromocao,
      editado_manualmente: item.editadoManualmente,
    }));

    if (updatePayload.length > 0) {
      await client.query(
        `
          WITH data AS (
            SELECT * FROM jsonb_to_recordset($2::jsonb) AS x(
              id uuid,
              preco_sugerido numeric,
              desconto_pct numeric,
              promocao boolean,
              preco_promocao numeric,
              data_inicio_promocao date,
              data_fim_promocao date,
              editado_manualmente boolean
            )
          )
          UPDATE itens_lista i
          SET
            preco_sugerido = d.preco_sugerido,
            desconto_pct = d.desconto_pct,
            promocao = d.promocao,
            preco_promocao = d.preco_promocao,
            data_inicio_promocao = d.data_inicio_promocao,
            data_fim_promocao = d.data_fim_promocao,
            editado_manualmente = d.editado_manualmente,
            atualizado_em = now()
          FROM data d
          WHERE i.id = d.id AND i.lista_id = $1
        `,
        [id, JSON.stringify(updatePayload)],
      );
    }

    await client.query(
      `
        UPDATE listas_aprovacao
        SET
          aplicar_promocao = $2,
          data_inicio_promocao = $3::date,
          data_fim_promocao = $4::date,
          observacao = $5,
          revisao = revisao + 1,
          atualizado_em = now()
        WHERE id = $1
      `,
      [
        id,
        input.aplicarPromocao,
        input.dataInicioPromocao,
        input.dataFimPromocao,
        input.observacao,
      ],
    );

    await logEvent(client, id, "EDICAO", user, {
      alteracoes: input.alteracoes.length,
      removidos: input.remover.length,
    });
  });

  const updated = await getApproval(id);
  if (!updated) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }
  return updated;
}

function buildVersionSnapshot(detail: ApprovalDetail) {
  return {
    codigo: detail.codigo,
    versao: detail.versao,
    status: detail.status,
    policy: {
      descontoPct: detail.descontoPct,
      naoAumentar: detail.naoAumentar,
      aplicarPromocao: detail.aplicarPromocao,
      dataInicioPromocao: detail.dataInicioPromocao,
      dataFimPromocao: detail.dataFimPromocao,
    },
    totais: {
      precoAtual: detail.precoAtualTotal,
      precoSugerido: detail.precoSugeridoTotal,
      variacao: detail.variacaoTotal,
    },
    itens: detail.itensLista,
  };
}

export async function approveApproval(
  id: string,
  revisao: number,
  user: string | null,
): Promise<ApprovalDetail> {
  if (!isUuid(id)) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }

  const detail = await getApproval(id);
  if (!detail) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }
  if (detail.status !== "PENDENTE") {
    throw new ApprovalStoreError(
      "Somente listas aguardando aprovação podem ser aprovadas.",
      409,
    );
  }
  if (detail.revisao !== revisao) {
    throw new ApprovalStoreError(
      "A lista foi alterada por outro usuário. Recarregue e tente novamente.",
      409,
    );
  }

  const validation = validateItemsForApproval(detail.itensLista, {
    aplicarPromocao: detail.aplicarPromocao,
    dataInicioPromocao: detail.dataInicioPromocao,
    dataFimPromocao: detail.dataFimPromocao,
  });
  if (validation) {
    throw new ApprovalStoreError(validation, 400);
  }

  await withTransaction(async (client) => {
    const header = await client.query<HeaderRow>(
      `SELECT * FROM listas_aprovacao WHERE id = $1 FOR UPDATE`,
      [id],
    );

    if (!header.rows[0]) {
      throw new ApprovalStoreError("Lista não encontrada.", 404);
    }
    if (header.rows[0].status !== "PENDENTE") {
      throw new ApprovalStoreError(
        "Somente listas aguardando aprovação podem ser aprovadas.",
        409,
      );
    }
    if (num(header.rows[0].revisao) !== revisao) {
      throw new ApprovalStoreError(
        "A lista foi alterada por outro usuário. Recarregue e tente novamente.",
        409,
      );
    }

    await client.query(
      `
        INSERT INTO versoes_lista (lista_id, versao, conteudo, aprovado_por)
        VALUES ($1, $2, $3::jsonb, $4)
      `,
      [id, detail.versao, JSON.stringify(buildVersionSnapshot(detail)), user],
    );

    await client.query(
      `
        UPDATE listas_aprovacao
        SET
          status = 'APROVADA',
          aprovado_em = now(),
          aprovado_por = $2,
          revisao = revisao + 1,
          atualizado_em = now()
        WHERE id = $1
      `,
      [id, user],
    );

    await logEvent(client, id, "APROVACAO", user, {
      versao: detail.versao,
    });
  });

  const approved = await getApproval(id);
  if (!approved) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }
  return approved;
}

export async function reopenApproval(
  id: string,
  user: string | null,
): Promise<ApprovalDetail> {
  if (!isUuid(id)) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }

  await withTransaction(async (client) => {
    const header = await client.query<HeaderRow>(
      `SELECT * FROM listas_aprovacao WHERE id = $1 FOR UPDATE`,
      [id],
    );

    if (!header.rows[0]) {
      throw new ApprovalStoreError("Lista não encontrada.", 404);
    }
    if (header.rows[0].status !== "APROVADA") {
      throw new ApprovalStoreError(
        "Somente listas aprovadas podem ser reabertas.",
        409,
      );
    }

    await client.query(
      `
        UPDATE listas_aprovacao
        SET
          status = 'PENDENTE',
          versao = versao + 1,
          revisao = revisao + 1,
          aprovado_em = NULL,
          aprovado_por = NULL,
          reaberto_em = now(),
          reaberto_por = $2,
          atualizado_em = now()
        WHERE id = $1
      `,
      [id, user],
    );

    await logEvent(client, id, "REABERTURA", user, {
      versaoAnterior: num(header.rows[0].versao),
    });
  });

  const reopened = await getApproval(id);
  if (!reopened) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }
  return reopened;
}

export async function cancelApproval(
  id: string,
  user: string | null,
): Promise<ApprovalDetail> {
  if (!isUuid(id)) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }

  await withTransaction(async (client) => {
    const header = await client.query<HeaderRow>(
      `SELECT * FROM listas_aprovacao WHERE id = $1 FOR UPDATE`,
      [id],
    );

    if (!header.rows[0]) {
      throw new ApprovalStoreError("Lista não encontrada.", 404);
    }
    if (header.rows[0].status !== "PENDENTE") {
      throw new ApprovalStoreError(
        "Somente listas aguardando aprovação podem ser canceladas.",
        409,
      );
    }

    await client.query(
      `
        UPDATE listas_aprovacao
        SET
          status = 'CANCELADA',
          cancelado_em = now(),
          cancelado_por = $2,
          revisao = revisao + 1,
          atualizado_em = now()
        WHERE id = $1
      `,
      [id, user],
    );

    await logEvent(client, id, "CANCELAMENTO", user);
  });

  const cancelled = await getApproval(id);
  if (!cancelled) {
    throw new ApprovalStoreError("Lista não encontrada.", 404);
  }
  return cancelled;
}

export async function logDownload(
  id: string,
  formato: string,
  user: string | null,
) {
  const client = await getPool().connect();
  try {
    await client.query(
      `INSERT INTO eventos_lista (lista_id, tipo, usuario, detalhes)
       VALUES ($1, 'DOWNLOAD', $2, $3::jsonb)`,
      [id, user, JSON.stringify({ formato })],
    );
  } finally {
    client.release();
  }
}

/** Recalcula desconto e diferença para itens usados em relatórios. */
export function normalizeItemForReport(item: ApprovalItem) {
  const descontoPct = calcDiscount(item.precoReferencia, item.precoSugerido);
  const diferencaPct = calcDifference(item.precoAtual, item.precoReferencia);
  return { ...item, descontoPct, diferencaPct };
}

export function itemsToTrayLines(items: ApprovalItem[]) {
  return items.map(itemToTrayLine);
}
