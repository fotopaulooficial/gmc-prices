// Teste ponta a ponta do fluxo de aprovação contra um servidor local.
// Uso:
//   npm run build && npm start (em outro terminal)
//   node --env-file=.env.local scripts/smoke-test.mjs
import pg from "pg";

const base = process.env.SMOKE_BASE_URL || "http://localhost:3000";
const user = process.env.BASIC_AUTH_USER || "";
const pass = process.env.BASIC_AUTH_PASS || "";
const auth = `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

const connectionString =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL;

let falhas = 0;
const check = (nome, ok, detalhe = "") => {
  console.log(`${ok ? "OK  " : "FALHA"} ${nome}${detalhe ? ` — ${detalhe}` : ""}`);
  if (!ok) falhas += 1;
};

const request = async (path, init = {}) => {
  const response = await fetch(new URL(path, base), {
    ...init,
    headers: {
      Authorization: auth,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text();
  return { response, body };
};

let listaId = null;
const listasCriadas = [];

try {
  // Produtos reais do Merchant para montar a seleção.
  const { getPrecos } = await import("../lib/merchant.ts");
  const rows = await getPrecos();
  const elegiveis = rows.filter((row) => row.referencia != null && row.referencia > 0);
  check("Merchant retorna produtos", elegiveis.length > 0, `${elegiveis.length} com referência`);
  if (elegiveis.length === 0) throw new Error("Sem produtos para testar.");

  const ids = elegiveis.slice(0, 4).map((row) => row.id);

  // 1. Cria a lista.
  const criacao = await request("/api/aprovacoes", {
    method: "POST",
    body: JSON.stringify({
      ids,
      descontoPct: 5,
      naoAumentar: true,
      aplicarPromocao: false,
      dataPromocaoInicio: null,
      dataPromocaoFim: null,
      observacao: "Lista de teste automático",
    }),
  });
  check("POST /api/aprovacoes cria lista", criacao.response.status === 201, `HTTP ${criacao.response.status}`);
  if (criacao.response.status !== 201) {
    console.log(JSON.stringify(criacao.body));
    throw new Error("Não foi possível criar a lista.");
  }

  const lista = criacao.body;
  listaId = lista.id;
  listasCriadas.push(lista.id);
  check("Lista nasce PENDENTE", lista.status === "PENDENTE", lista.status);
  check("Lista tem itens", lista.itensLista.length > 0, `${lista.itensLista.length} item(ns)`);

  // 2. Download oficial bloqueado antes da aprovação.
  const bloqueado = await request(`/api/aprovacoes/${listaId}/export?formato=csv`);
  check("Arquivo oficial bloqueado em PENDENTE", bloqueado.response.status === 409, `HTTP ${bloqueado.response.status}`);

  // 3. Relatório disponível mesmo pendente.
  const relatorio = await request(`/api/aprovacoes/${listaId}/relatorio?tipo=precos&formato=csv`);
  check("Relatório disponível em PENDENTE", relatorio.response.status === 200, `HTTP ${relatorio.response.status}`);

  // 4. Edita: altera preço do 1º item, remove o 2º quando existir.
  const primeiro = lista.itensLista[0];
  const segundo = lista.itensLista[1];
  const novoPreco = Math.max(0.01, Math.round((primeiro.precoAtual * 0.8) * 100) / 100);
  const edicao = await request(`/api/aprovacoes/${listaId}`, {
    method: "PATCH",
    body: JSON.stringify({
      revisao: lista.revisao,
      aplicarPromocao: false,
      dataInicioPromocao: null,
      dataFimPromocao: null,
      observacao: "Editada pelo teste",
      alteracoes: [{ id: primeiro.id, precoSugerido: novoPreco }],
      remover: segundo ? [segundo.id] : [],
    }),
  });
  check("PATCH edita a lista", edicao.response.status === 200, `HTTP ${edicao.response.status}`);
  const editada = edicao.body;
  const itemEditado = editada.itensLista.find((item) => item.id === primeiro.id);
  check("Preço sugerido foi atualizado", itemEditado && Math.abs(itemEditado.precoSugerido - novoPreco) < 0.011, itemEditado ? String(itemEditado.precoSugerido) : "item ausente");
  if (segundo) {
    check("Item removido", !editada.itensLista.some((item) => item.id === segundo.id), `${editada.itensLista.length} restante(s)`);
  }

  // 5. Aprova.
  const aprovacao = await request(`/api/aprovacoes/${listaId}/aprovar`, {
    method: "POST",
    body: JSON.stringify({ revisao: editada.revisao }),
  });
  check("Aprovação", aprovacao.response.status === 200, `HTTP ${aprovacao.response.status}`);
  if (aprovacao.response.status === 200) {
    check("Status vira APROVADA", aprovacao.body.status === "APROVADA", aprovacao.body.status);
    check("Versão registrada", aprovacao.body.versoes.length > 0, `${aprovacao.body.versoes.length} versão(ões)`);
  }

  // 6. Baixa o arquivo oficial.
  const csv = await request(`/api/aprovacoes/${listaId}/export?formato=csv`);
  check("CSV oficial liberado", csv.response.status === 200, `HTTP ${csv.response.status}`);
  if (csv.response.status === 200) {
    const linhas = String(csv.body).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    check("CSV tem cabeçalho de 6 colunas", linhas[0].split(";").length === 6, linhas[0]);
  }

  const xlsx = await request(`/api/aprovacoes/${listaId}/export?formato=xlsx`);
  check("XLSX oficial liberado", xlsx.response.status === 200, `HTTP ${xlsx.response.status}`);

  // 7. Cenário de promoção: sugerido menor que o preço atual.
  const promoIds = elegiveis
    .filter(
      (row) =>
        row.preco != null &&
        row.preco > 0 &&
        row.referencia != null &&
        row.referencia * 0.5 < row.preco,
    )
    .slice(0, 2)
    .map((row) => row.id);
  check("Produtos elegíveis para promoção", promoIds.length > 0, `${promoIds.length}`);

  if (promoIds.length > 0) {
    const promo = await request("/api/aprovacoes", {
      method: "POST",
      body: JSON.stringify({
        ids: promoIds,
        descontoPct: 50,
        naoAumentar: true,
        aplicarPromocao: true,
        dataPromocaoInicio: "2026-12-15",
        dataPromocaoFim: "2026-12-31",
        observacao: "Teste de promoção",
      }),
    });
    check("Lista com promoção criada", promo.response.status === 201, `HTTP ${promo.response.status}`);

    if (promo.response.status === 201) {
      listasCriadas.push(promo.body.id);
      const aprovadaPromo = await request(
        `/api/aprovacoes/${promo.body.id}/aprovar`,
        { method: "POST", body: JSON.stringify({ revisao: promo.body.revisao }) },
      );
      check("Promoção aprovada", aprovadaPromo.response.status === 200, `HTTP ${aprovadaPromo.response.status}`);

      const csvPromo = await request(
        `/api/aprovacoes/${promo.body.id}/export?formato=csv`,
      );
      check("CSV de promoção liberado", csvPromo.response.status === 200, `HTTP ${csvPromo.response.status}`);
      if (csvPromo.response.status === 200) {
        const linhasPromo = String(csvPromo.body)
          .replace(/^\uFEFF/, "")
          .trim()
          .split(/\r?\n/);
        const codigo = promoIds[0].split("~").pop().split("-")[0];
        const linha = linhasPromo.find((l) => l.startsWith(`${codigo};`));
        const campos = linha ? linha.split(";") : [];
        const precoPromo = campos[campos.length - 2];
        const precoVenda = campos[campos.length - 1];
        check(
          "Promoção preenche as datas e o preço com promoção",
          Boolean(linha) &&
            campos[campos.length - 4] === "15/12/2026" &&
            campos[campos.length - 3] === "31/12/2026" &&
            /^\d+,\d{2}$/.test(precoPromo) &&
            /^\d+,\d{2}$/.test(precoVenda),
          linha || "linha não encontrada",
        );
      }
    }
  }

  // 8. Reabre e aprova de novo (versão 2).
  const reabertura = await request(`/api/aprovacoes/${listaId}/reabrir`, { method: "POST" });
  check("Reabertura", reabertura.response.status === 200, `HTTP ${reabertura.response.status}`);
  if (reabertura.response.status === 200) {
    check("Volta para PENDENTE", reabertura.body.status === "PENDENTE", reabertura.body.status);
    check("Versão incrementada", reabertura.body.versao >= 2, String(reabertura.body.versao));
  }

  const reaplicacao = await request(`/api/aprovacoes/${listaId}/aprovar`, {
    method: "POST",
    body: JSON.stringify({ revisao: reabertura.body.revisao }),
  });
  check("Reaprovação", reaplicacao.response.status === 200, `HTTP ${reaplicacao.response.status}`);
  if (reaplicacao.response.status === 200) {
    check(
      "Duas versões no histórico",
      reaplicacao.body.versoes.length >= 2,
      `${reaplicacao.body.versoes.length}`,
    );
  }
} catch (error) {
  console.error(error);
  falhas += 1;
} finally {
  if (listasCriadas.length > 0 && connectionString) {
    const client = new pg.Client({
      connectionString,
      ssl: connectionString.includes("localhost") ? undefined : { rejectUnauthorized: false },
    });
    try {
      await client.connect();
      await client.query("DELETE FROM listas_aprovacao WHERE id = ANY($1::uuid[])", [
        listasCriadas,
      ]);
      console.log(`Limpeza: ${listasCriadas.length} lista(s) de teste removida(s).`);
    } catch (error) {
      console.error("Limpeza falhou:", error.message);
    } finally {
      await client.end();
    }
  }

  console.log(falhas === 0 ? "\nTeste ponta a ponta OK." : `\n${falhas} verificação(ões) falharam.`);
  process.exitCode = falhas === 0 ? 0 : 1;
}
