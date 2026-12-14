-- Schema do fluxo de aprovação de preços.
-- Aplicar no Neon/Postgres antes de usar as telas de aprovação.

CREATE TABLE IF NOT EXISTS listas_aprovacao (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero BIGSERIAL UNIQUE NOT NULL,
  codigo TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDENTE'
    CHECK (status IN ('PENDENTE', 'APROVADA', 'CANCELADA')),
  versao INTEGER NOT NULL DEFAULT 1,
  revisao INTEGER NOT NULL DEFAULT 1,

  desconto_pct NUMERIC(5,2) NOT NULL,
  nao_aumentar BOOLEAN NOT NULL DEFAULT TRUE,
  aplicar_promocao BOOLEAN NOT NULL DEFAULT FALSE,
  data_inicio_promocao DATE,
  data_fim_promocao DATE,
  observacao TEXT,

  capturado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  criado_por TEXT,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),

  aprovado_em TIMESTAMPTZ,
  aprovado_por TEXT,
  reaberto_em TIMESTAMPTZ,
  reaberto_por TEXT,
  cancelado_em TIMESTAMPTZ,
  cancelado_por TEXT
);

-- Garante a coluna de concorrência mesmo em bancos criados antes da revisão.
ALTER TABLE listas_aprovacao
  ADD COLUMN IF NOT EXISTS revisao INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS itens_lista (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lista_id UUID NOT NULL REFERENCES listas_aprovacao(id) ON DELETE CASCADE,
  ordem INTEGER NOT NULL,

  tray_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  marca TEXT NOT NULL DEFAULT '',

  preco_atual NUMERIC(12,2) NOT NULL,
  preco_referencia NUMERIC(12,2) NOT NULL,
  preco_sugerido_original NUMERIC(12,2) NOT NULL,
  preco_sugerido NUMERIC(12,2) NOT NULL,
  desconto_pct NUMERIC(7,2) NOT NULL,
  diferenca_pct NUMERIC(7,2),

  variacao BOOLEAN NOT NULL DEFAULT FALSE,
  itens_count INTEGER NOT NULL DEFAULT 1,

  promocao BOOLEAN NOT NULL DEFAULT FALSE,
  preco_promocao NUMERIC(12,2),
  data_inicio_promocao DATE,
  data_fim_promocao DATE,

  editado_manualmente BOOLEAN NOT NULL DEFAULT FALSE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (lista_id, tray_id)
);

CREATE TABLE IF NOT EXISTS ofertas_lista (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES itens_lista(id) ON DELETE CASCADE,
  google_id TEXT NOT NULL,
  titulo TEXT NOT NULL,
  marca TEXT NOT NULL DEFAULT '',
  preco NUMERIC(12,2),
  referencia NUMERIC(12,2),
  diferenca_pct NUMERIC(7,2),
  preco_sugerido_calculado NUMERIC(12,2),
  variacao BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS eventos_lista (
  id BIGSERIAL PRIMARY KEY,
  lista_id UUID NOT NULL REFERENCES listas_aprovacao(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (
    tipo IN ('CRIACAO', 'EDICAO', 'APROVACAO', 'REABERTURA', 'CANCELAMENTO', 'DOWNLOAD')
  ),
  usuario TEXT,
  detalhes JSONB,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS versoes_lista (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lista_id UUID NOT NULL REFERENCES listas_aprovacao(id) ON DELETE CASCADE,
  versao INTEGER NOT NULL,
  conteudo JSONB NOT NULL,
  aprovado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  aprovado_por TEXT,
  UNIQUE (lista_id, versao)
);

CREATE INDEX IF NOT EXISTS idx_listas_status
  ON listas_aprovacao (status, criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_itens_lista
  ON itens_lista (lista_id, ordem);

CREATE INDEX IF NOT EXISTS idx_ofertas_item
  ON ofertas_lista (item_id);

CREATE INDEX IF NOT EXISTS idx_eventos_lista
  ON eventos_lista (lista_id, criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_versoes_lista
  ON versoes_lista (lista_id, versao DESC);
