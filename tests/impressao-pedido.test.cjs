const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, mocks = {}, extra = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => mocks[name] ?? require(name), ...extra });
  return module.exports;
}

test("página tem largura de 80 mm e altura suficiente, sem o tamanho inválido auto", () => {
  const { tamanhoPaginaCupom, ESTILO_CUPOM_80MM } = load("lib/impressao-pedido.ts");
  assert.equal(tamanhoPaginaCupom(960), "@page { size: 80mm 256mm; margin: 0; }");
  assert.equal(tamanhoPaginaCupom(100), "@page { size: 80mm 40mm; margin: 0; }");
  assert.equal(tamanhoPaginaCupom(9600), "@page { size: 80mm 2542mm; margin: 0; }");
  assert.throws(() => tamanhoPaginaCupom(0), /medir/);
  assert.ok(ESTILO_CUPOM_80MM.includes("padding: 4mm"));
  assert.ok(ESTILO_CUPOM_80MM.includes("font-size: 10.25pt"));
});

test("impressão usa documento isolado e não imprime o painel ou a janela de detalhes", async () => {
  let impresso = 0, removido = 0, fechou;
  const estilos = [], copiado = { classe: "cupom" };
  const doc = {
    fonts: { ready: Promise.resolve() },
    head: { append: (...elementos) => estilos.push(...elementos) },
    body: { append: elemento => assert.equal(elemento, copiado) },
    open() {}, write() {}, close() {},
    createElement: () => ({ textContent: "" }),
    importNode: elemento => { assert.equal(elemento, copiado); return copiado; },
    querySelector: () => ({ getBoundingClientRect: () => ({ height: 960 }) }),
  };
  const janela = {
    addEventListener: (evento, fn) => { assert.equal(evento, "afterprint"); fechou = fn; },
    focus() {}, print: () => { impresso++; },
  };
  const frame = { style: {}, setAttribute() {}, contentDocument: doc, contentWindow: janela, remove: () => { removido++; } };
  const helper = load("lib/impressao-pedido.ts", {}, {
    document: { createElement: () => frame, body: { appendChild: elemento => assert.equal(elemento, frame) } },
    window: { setTimeout() {} },
  });
  await helper.imprimirCupom80mm({ querySelector: () => copiado }, "42");
  assert.equal(impresso, 1);
  assert.equal(doc.title, "Pedido 42");
  assert.ok(estilos[1].textContent.includes("80mm 256mm"));
  assert.equal(removido, 0);
  fechou();
  assert.equal(removido, 1);
});

test("erro ao preparar impressão remove o documento auxiliar", async () => {
  let removido = false;
  const frame = { style: {}, setAttribute() {}, remove: () => { removido = true; } };
  const helper = load("lib/impressao-pedido.ts", {}, {
    document: { createElement: () => frame, body: { appendChild() {} } },
  });
  await assert.rejects(helper.imprimirCupom80mm({ querySelector: () => ({}) }, "42"), /navegador/);
  assert.equal(removido, true);
});

const helper = load("lib/impressao-pedido.ts");
const pagamentos = load("lib/pagamentos.ts");
const Cupom = load("components/CupomPedido.tsx", {
  "@/lib/impressao-pedido": helper, "@/lib/empresa": {}, "@/lib/pagamentos": pagamentos,
}).default;
const empresa = {
  id: "loja", nome: "Loja de Teste", slug: "teste", endereco: "Rua de Teste, 583",
  cidade: "Juiz de Fora", estado: "MG", telefone: "(32) 3333-3333", cep: "36000-000",
};
const pedido = {
  numero: 42, criado_em: "2026-12-09T15:00:00Z", tipo_entrega: "entrega",
  forma_pagamento: "dinheiro", valor_total: 62.5, taxa_entrega: 0, frete_gratis: true,
  desconto_fidelidade: 2.5, precisa_troco: true, troco_para: 100,
  clientes: { nome: "Cliente de teste", telefone: "(32) 99999-0000" },
  endereco_entrega: "Rua com nome comprido para conferir a quebra de linha, 1500, apartamento 123, Centro, Juiz de Fora — MG",
  observacoes: "Pedido de teste.\nSem cebola e com molho separado.",
  tempo_producao: "30 a 40 minutos\nConsultar ao retirar.",
};
const itens = [{
  id: "item", quantidade: 2, produto_nome: "Sanduíche artesanal com nome longo para conferir quebra de linha",
  categoria_nome: "Sanduíches artesanais", variacao_nome: "Tamanho grande", preco_unitario: 32.5,
  adicionais: [{ id: "ad", nome: "Queijo e bacon com molho separado" }],
}];

test("cupom mantém conteúdo e valores para entrega e retirada, sem imprimir vazio", () => {
  const html = renderToStaticMarkup(React.createElement(Cupom, { pedido, empresa, itens }));
  for (const texto of ["Loja de Teste", "Sanduíches artesanais", "Tamanho grande", "Queijo e bacon", "GRÁTIS", "100,00", "62,50", "30 a 40", "Observações"]) {
    assert.ok(html.includes(texto), texto);
  }
  const retirada = renderToStaticMarkup(React.createElement(Cupom, { pedido: { ...pedido, tipo_entrega: "retirada" }, empresa, itens }));
  assert.ok(retirada.includes("RETIRADA NA LOJA"));
  assert.ok(!retirada.includes("ENDEREÇO DE ENTREGA"));
  assert.ok(renderToStaticMarkup(React.createElement(Cupom, { pedido, empresa, itens: [] })).includes('disabled=""'));
});

if (process.env.RENDER_CUPOM) {
  for (const [nome, lista] of [["normal", itens], ["longo", Array.from({ length: 25 }, (_, i) => ({ ...itens[0], id: String(i) }))]]) {
    const html = renderToStaticMarkup(React.createElement(Cupom, { pedido, empresa, itens: lista }));
    const inicio = html.indexOf('<div class="cupom">');
    const fim = html.indexOf("</div><style");
    const cupom = html.slice(inicio, fim);
    fs.writeFileSync(`/tmp/cupom-${nome}.html`, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:80mm}${helper.ESTILO_CUPOM_80MM}@page{size:80mm 2000mm;margin:0}</style>${cupom}`);
  }
}
