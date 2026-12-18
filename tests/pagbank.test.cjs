const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const crypto = require("node:crypto");
const QRCode = require("qrcode");

function load(file, mocks = {}, extra = {}) {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, {
    module, exports: module.exports, require: name => mocks[name] ?? require(name),
    process: { env: { SUPABASE_SERVICE_ROLE_KEY: "fixture", NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co" } },
    Buffer, URL, Request, AbortSignal, console: { error() {} }, ...extra,
  });
  return module.exports;
}
class Reply {
  constructor(body, options = {}) { this.body = body; this.status = options.status ?? 200; }
  static json(body, options) { return new Reply(body, options); }
}
const id = "8333409a-a50d-4174-b8f4-0ad9253be6ec";
const pedido = {
  id, numero: 99, empresa_id: "empresa",
  valor_total: 6.9, status_pagamento: "pendente", status_pedido: "recebido",
  forma_pagamento: "pix", provedor_pagamento: "pagbank", pagamento_externo_id: null,
};
const order = {
  id: "ORDE_fixture", reference_id: id,
  qr_codes: [{ amount: { value: 690 }, text: "pix-fixture-to-render" }],
};
function banco(p = { ...pedido }) {
  const filtros = [];
  let gravacoes = 0;
  return {
    filtros, get gravacoes() { return gravacoes; },
    db: {
      from(tabela) {
        let gravando = false;
        const q = {
          select: () => q, is: () => q,
          eq: (campo, valor) => { filtros.push([tabela, campo, valor]); return q; },
          update: valor => { gravacoes++; gravando = true; Object.assign(p, valor); return q; },
          single: async () => ({ data: p, error: null }),
          maybeSingle: async () => ({
            data: tabela === "integracoes_credenciais"
              ? { ambiente: "producao", credenciais: { token: "fixture-token" } }
              : { valor: { pix_online: true } }, error: null,
          }),
          then: resolve => resolve({ data: gravando ? [{ id }] : [], error: null }),
        };
        return q;
      },
      rpc: async () => ({ data: [{ provedor: "pagbank", ativo: true }], error: null }),
    },
  };
}
function rota(b, api) {
  return load("app/api/pagamentos/pagbank/pix/route.ts", {
    "next/server": { NextResponse: Reply },
    "@supabase/supabase-js": { createClient: () => b.db },
    "@/lib/pagbank/server": api,
    "@/lib/pagamentos": { pagamentoPermitido: () => true },
    qrcode: QRCode,
  });
}
function requisicao(cpf = "12345678909") {
  return new Request("https://frutos-de-goias-jf.vercel.app/api/pagamentos/pagbank/pix", {
    method: "POST", body: JSON.stringify({ pedidoId: id, email: "fixture@example.com", cpf }),
  });
}
const server = load("lib/pagbank/server.ts");
test("API PagBank usa produção, idempotência e identifica liberação sem revelar dados do gateway", async () => {
  let enviado;
  const api = load("lib/pagbank/server.ts", {}, {
    fetch: async (url, options) => {
      enviado = { url, options };
      return { ok: false, status: 403, json: async () => ({ error_messages: [{
        error: "ACCESS_DENIED", description: "whitelist access required. Customer secret@example.com",
      }] }) };
    },
  });
  await assert.rejects(api.criarPedidoPagBank({ token: "fixture-token", ambiente: "producao" }, {}, id), error => {
    assert.equal(error.status, 403);
    assert.equal(error.liberacaoNecessaria, true);
    assert.equal(error.message.includes("secret"), false);
    return true;
  });
  assert.equal(enviado.url, "https://api.pagseguro.com/orders");
  assert.equal(enviado.options.headers["x-idempotency-key"], id);
});

test("Pix gera imagem PNG e copia e cola, e repetição consulta a mesma cobrança", async () => {
  const b = banco();
  let criacoes = 0, consultas = 0;
  const api = { ...server,
    criarPedidoPagBank: async (_c, payload, chave) => {
      criacoes++;
      assert.equal(chave, id);
      assert.equal(payload.qr_codes[0].amount.value, 690);
      return order;
    },
    consultarPedidoPagBank: async () => { consultas++; return order; },
  };
  const route = rota(b, api);
  for (let i = 0; i < 2; i++) {
    const resposta = await route.POST(requisicao());
    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.ambiente, "producao");
    assert.equal(resposta.body.qrCode, order.qr_codes[0].text);
    assert.ok(resposta.body.qrCodeBase64.startsWith("data:image/png;base64,iVBOR"));
  }
  assert.equal(criacoes, 1);
  assert.equal(consultas, 1);
  assert.equal(b.gravacoes, 1);
  assert.ok(b.filtros.some(([t, k, v]) => t === "pedidos" && k === "empresa_id" && v === "empresa"));
});

test("CPF inválido, pedido cancelado e resposta divergente não vinculam cobrança", async () => {
  for (const caso of ["cpf", "cancelado", "valor", "referencia"]) {
    const b = banco({ ...pedido, status_pedido: caso === "cancelado" ? "cancelado" : "recebido" });
    const route = rota(b, { ...server, criarPedidoPagBank: async () => ({
      ...order, reference_id: caso === "referencia" ? "outra" : id,
      qr_codes: [{ text: "fixture", amount: { value: caso === "valor" ? 691 : 690 } }],
    }) });
    const resposta = await route.POST(requisicao(caso === "cpf" ? "123" : undefined));
    assert.equal(resposta.status, caso === "cpf" ? 400 : caso === "cancelado" ? 409 : 502);
    assert.equal(b.gravacoes, 0);
  }
});

test("recusa de produção informa ambiente correto e liberação quando identificada", async () => {
  for (const liberacao of [false, true]) {
    const route = rota(banco(), { ...server, criarPedidoPagBank: async () => {
      throw new server.PagBankApiError(403, "fixture", liberacao);
    } });
    const resposta = await route.POST(requisicao());
    assert.equal(resposta.status, 502);
    assert.ok(resposta.body.error.includes("produção"));
    assert.ok(!resposta.body.error.includes("Sandbox"));
    assert.equal(resposta.body.codigo, liberacao ? "PAGBANK_LIBERACAO_NECESSARIA" : "PAGBANK_HTTP_403");
  }
});

test("webhook verifica assinatura ECDSA e confirma referência e valor na API antes de marcar pago", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  for (const caso of ["pago", "assinatura", "valor", "referencia", "pendente", "sem-produto", "corpo-divergente"]) {
    let gravacoes = 0;
    const db = {
      from(tabela) {
        const q = {
          select: () => q, eq: () => q,
          maybeSingle: async () => ({ data: tabela === "pedidos"
            ? { ...pedido, pagamento_externo_id: order.id }
            : { ambiente: "producao", credenciais: { token: "fixture" } } }),
          update: () => { gravacoes++; return q; },
          then: resolve => resolve({ error: null }),
        };
        return q;
      },
    };
    const route = load("app/api/pagamentos/pagbank/webhook/route.ts", {
      "next/server": { NextResponse: Reply },
      "@supabase/supabase-js": { createClient: () => db },
      "@/lib/pagbank/server": { consultarPedidoPagBank: async () => ({
        ...order, reference_id: caso === "referencia" ? "outro" : id,
        charges: [{ status: caso === "pendente" ? "WAITING" : "PAID", amount: { value: caso === "valor" ? 1 : 690 } }],
      }) },
    }, { fetch: async (url) => { assert.equal(url, "https://api.pagseguro.com/public-keys/webhook"); return { ok: true, json: async () => ({
      public_key: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    }) }; } });
    const raw = JSON.stringify({ id: caso === "corpo-divergente" ? "ORDE_outro" : order.id, charges: [{ status: "PAID" }] });
    const assinatura = crypto.sign("sha256", Buffer.from(raw), privateKey).toString("base64");
    const resposta = await route.POST(new Request("https://example.test", {
      method: "POST", body: raw, headers: { ...(caso === "sem-produto" ? {} : { "x-product-id": order.id }), "x-payload-signature": caso === "assinatura" ? "invalid" : assinatura },
    }));
    assert.equal(gravacoes, caso === "pago" ? 1 : 0);
    assert.equal(resposta.status, caso === "assinatura" ? 401 : caso === "sem-produto" ? 400 : ["referencia", "corpo-divergente"].includes(caso) ? 409 : 200);
  }
});


test("PagBank Connect renova tokens com o refresh_token rotativo e credenciais da plataforma", async () => {
  let chamada;
  const oauth = load("lib/pagbank/server.ts", {}, {
    process: { env: {
      PAGBANK_CLIENT_ID: "client-fixture",
      PAGBANK_CLIENT_SECRET: "secret-fixture",
      PAGBANK_CONNECT_AUTH_TOKEN: "platform-fixture",
    } },
    fetch: async (url, options) => {
      chamada = { url, options };
      return { ok: true, json: async () => ({
        access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600,
      }) };
    },
  });
  const tokens = await oauth.renovarTokenPagBank("old-refresh", "sandbox");
  assert.equal(chamada.url, "https://sandbox.api.pagseguro.com/oauth2/refresh");
  assert.equal(chamada.options.headers.Authorization, "Bearer platform-fixture");
  assert.equal(chamada.options.headers.X_CLIENT_ID, "client-fixture");
  assert.equal(chamada.options.headers.X_CLIENT_SECRET, "secret-fixture");
  assert.deepEqual(JSON.parse(chamada.options.body), {
    grant_type: "refresh_token", refresh_token: "old-refresh",
  });
  assert.equal(tokens.access_token, "new-access");
  assert.equal(tokens.refresh_token, "new-refresh");
});

test("PagBank Connect OAuth exige a configuração da plataforma", async () => {
  const oauth = load("lib/pagbank/server.ts", {}, { process: { env: {} } });
  await assert.rejects(
    oauth.renovarTokenPagBank("old-refresh", "producao"),
    /Credenciais da plataforma PagBank Connect incompletas/,
  );
});

test("Connect PagBank cria state protegido e callback salva tokens sem expô-los na URL", () => {
  const start = fs.readFileSync("app/api/integracoes/pagbank/conectar/route.ts", "utf8");
  const callback = fs.readFileSync("app/api/integracoes/pagbank/callback/route.ts", "utf8");
  const migration = fs.readFileSync("supabase/migrations/20261218110000_pagbank_connect_oauth.sql", "utf8");
  assert.match(start, /criar_estado_oauth_pagbank/);
  assert.match(start, /connect\.sandbox\.pagbank\.com\.br/);
  assert.match(callback, /eq\("provedor", "pagbank"\)/);
  assert.match(callback, /refresh_token: tokens\.refresh_token/);
  assert.match(callback, /PAGBANK_CONNECT_AUTH_TOKEN/);
  assert.match(migration, /public\.is_admin_empresa/);
  assert.match(migration, /'pagbank'/);
});


test("chave pública de cartão é consultada e criada apenas quando ainda não existe", async () => {
  const calls = [];
  const api = load("lib/pagbank/server.ts", {}, {
    fetch: async (url, options) => {
      calls.push({ url, options });
      if (calls.length === 1) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 201, json: async () => ({ public_key: "public-card-key" }) };
    },
  });
  const key = await api.obterChavePublicaCartaoPagBank({ token: "seller-token", ambiente: "sandbox" });
  assert.equal(key, "public-card-key");
  assert.equal(calls[0].url, "https://sandbox.api.pagseguro.com/public-keys/card");
  assert.equal(calls[1].url, "https://sandbox.api.pagseguro.com/public-keys");
  assert.deepEqual(JSON.parse(calls[1].options.body), { type: "card" });
});

test("cartão PagBank é criptografado no cliente e enviado com captura automática sem guardar PAN ou CVV", async () => {
  let payload, update;
  const pedidoFixture = {
    id, numero: 77, empresa_id: "empresa", cliente_id: "cliente", valor_total: 69,
    status_pagamento: "pendente", status_pedido: "recebido", forma_pagamento: "cartao",
    provedor_pagamento: "pagbank", pagamento_externo_id: null,
    clientes: { nome: "Cliente Fixture", cpf: "12345678909", telefone: "11999999999", whatsapp: "11999999999" },
  };
  const db = {
    from(table) {
      let isUpdate = false;
      const q = {
        select: () => q, eq: () => q, is: () => q,
        single: async () => ({ data: pedidoFixture, error: null }),
        maybeSingle: async () => ({ data: table === "configuracoes_loja"
          ? { valor: { cartao_online: true } }
          : { ambiente: "sandbox", credenciais: { token: "seller-token" } }, error: null }),
        update: value => { update = value; isUpdate = true; return q; },
        then: resolve => resolve({ data: isUpdate ? [{ id }] : [], error: null }),
      };
      return q;
    },
    rpc: async () => ({ data: [{ provedor: "pagbank", ativo: true }], error: null }),
  };
  class ApiError extends Error {}
  const route = load("app/api/pagamentos/pagbank/cartao/route.ts", {
    "next/server": { NextResponse: Reply },
    "@supabase/supabase-js": { createClient: () => db },
    "@/lib/pagbank/server": {
      criarPedidoPagBank: async (_credentials, body, idempotencyKey) => {
        payload = body;
        assert.equal(idempotencyKey, id);
        return { id: "ORDE_card-fixture", reference_id: id, charges: [{
          status: "PAID", amount: { value: 6900 },
        }] };
      },
      renovarTokenPagBank: async () => { throw new Error("unexpected refresh"); },
      PagBankApiError: ApiError,
    },
    "@/lib/pagamentos": { pagamentoPermitido: () => true },
  });
  const response = await route.POST(new Request("https://store.example/api/pagamentos/pagbank/cartao", {
    method: "POST",
    body: JSON.stringify({
      pedidoId: id, email: "buyer@example.com", encryptedCard: "encrypted-card-token-".repeat(8),
      holder: "Titular Fixture", installments: 1,
    }),
  }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, "pago");
  assert.equal(payload.charges[0].payment_method.type, "CREDIT_CARD");
  assert.equal(payload.charges[0].payment_method.capture, true);
  assert.equal(payload.charges[0].payment_method.card.encrypted, "encrypted-card-token-".repeat(8));
  assert.equal(payload.charges[0].payment_method.card.store, false);
  assert.equal(payload.charges[0].payment_method.holder.tax_id, "12345678909");
  assert.equal(update.status_pagamento, "pago");
  assert.equal(JSON.stringify(payload).includes("12345678909"), true);
  assert.equal(JSON.stringify(payload).includes("4111111111111111"), false);
});

test("callback PagBank consome state uma única vez antes de trocar o código", async () => {
  let consumed = false, exchanges = 0, credentialWrites = 0;
  const db = {
    from(table) {
      const q = {
        update: () => q, select: () => q, eq: () => q, is: () => q, gt: () => q,
        maybeSingle: async () => {
          if (table !== "oauth_estados") return { data: null, error: null };
          if (consumed) return { data: null, error: null };
          consumed = true;
          return { data: { id: "state-fixture", empresa_id: "empresa" }, error: null };
        },
        upsert: async () => {
          if (table === "integracoes_credenciais") credentialWrites++;
          return { error: null };
        },
      };
      return q;
    },
  };
  const route = load("app/api/integracoes/pagbank/callback/route.ts", {
    "next/server": { NextResponse: { redirect: url => ({ url: String(url) }) } },
    "@supabase/supabase-js": { createClient: () => db },
  }, {
    process: { env: {
      SUPABASE_SERVICE_ROLE_KEY: "fixture", NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co",
      PAGBANK_CLIENT_ID: "fixture", PAGBANK_CLIENT_SECRET: "fixture",
      PAGBANK_CONNECT_AUTH_TOKEN: "fixture", PAGBANK_REDIRECT_URI: "https://example.test/callback",
    } },
    fetch: async () => {
      exchanges++;
      assert.equal(consumed, true);
      return { ok: true, json: async () => ({ access_token: "access", refresh_token: "refresh", expires_in: 3600 }) };
    },
  });
  const url = "https://example.test/callback?code=fixture&state=" + "a".repeat(64);
  const results = await Promise.all([route.GET(new Request(url)), route.GET(new Request(url))]);
  assert.equal(exchanges, 1);
  assert.equal(credentialWrites, 1);
  assert.deepEqual(results.map(r => new URL(r.url).searchParams.get("pb")).sort(), ["conectado", "erro"]);
});
