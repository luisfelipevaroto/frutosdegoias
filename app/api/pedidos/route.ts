import { createHash } from "node:crypto";
import { jsonCanonico } from "@/lib/solicitacao-pedido";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { pagamentoPermitido, provedorDisponivel } from "@/lib/pagamentos";
import { cepNaFaixa, limparCep, normalizarEntrega } from "@/lib/regras-entrega";
export async function POST(request: Request) {
  try {
    const body = await request.json(),
      {
        cliente,
        tipoEntrega,
        endereco,
        cepEntrega,
        pagamento,
        itens,
        usarFidelidade,
        empresaId,
        pagamentoOnline,
        observacoes,
        precisaTroco,
        trocoPara,
        taxaEntrega,
        provedorEntrega,
        quoteId,
      } = body;
    if (!["entrega", "retirada"].includes(tipoEntrega))
      return NextResponse.json(
        { error: "Tipo de entrega inválido." },
        { status: 400 },
      );
    if (!empresaId)
      return NextResponse.json(
        { error: "Empresa não identificada" },
        { status: 400 },
      );
    if (!Array.isArray(itens) || !itens.length)
      return NextResponse.json({ error: "Carrinho vazio" }, { status: 400 });
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key)
      return NextResponse.json(
        { error: "Servidor não configurado." },
        { status: 503 },
      );
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key);
    const { chaveSolicitacao, ...requestData } = body;
    const impressao = createHash("sha256")
      .update(jsonCanonico(requestData))
      .digest("hex");
    if (
      chaveSolicitacao !== undefined &&
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(chaveSolicitacao)
    )
      return NextResponse.json(
        { error: "Solicitação inválida." },
        { status: 400 },
      );
    if (chaveSolicitacao) {
      const previous = await db
        .from("pedidos_solicitacoes")
        .select("impressao,resultado")
        .eq("empresa_id", empresaId)
        .eq("chave", chaveSolicitacao)
        .maybeSingle();
      if (previous.error)
        return NextResponse.json(
          { error: "Não foi possível conferir a solicitação." },
          { status: 503 },
        );
      if (previous.data) {
        if (previous.data.impressao !== impressao)
          return NextResponse.json(
            { error: "Esta solicitação já foi usada para outro pedido." },
            { status: 409 },
          );
        return NextResponse.json({
          ...previous.data.resultado,
          recuperado: true,
        });
      }
    }
    const [
      { data: empresa },
      { data: ec },
      { data: pc },
      { data: statusPagamento, error: statusErro },
    ] = await Promise.all([
      db
        .from("empresas")
        .select("id,cep")
        .eq("id", empresaId)
        .eq("ativo", true)
        .single(),
      db
        .from("configuracoes_loja")
        .select("valor")
        .eq("empresa_id", empresaId)
        .eq("chave", "entrega")
        .maybeSingle(),
      db
        .from("configuracoes_loja")
        .select("valor")
        .eq("empresa_id", empresaId)
        .eq("chave", "pagamentos")
        .maybeSingle(),
      db.rpc("status_pagamento_online", { p_empresa_id: empresaId }),
    ]);
    if (!empresa)
      return NextResponse.json(
        { error: "Empresa indisponível." },
        { status: 404 },
      );
    const ent = normalizarEntrega(ec?.valor || {}),
      pag = (pc?.valor || {}) as any;
    if (tipoEntrega === "retirada" && ent.retirada === false)
      return NextResponse.json(
        { error: "Retirada indisponível." },
        { status: 400 },
      );
    if (tipoEntrega === "entrega") {
      if (!(ent.propria || ent.uber_direct || ent.ifood || ent.entrega_99))
        return NextResponse.json(
          { error: "Entrega indisponível." },
          { status: 400 },
        );
      const cep = limparCep(cepEntrega);
      if (cep.length !== 8 || !endereco)
        return NextResponse.json(
          { error: "Endereço de entrega inválido." },
          { status: 400 },
        );
      if (provedorEntrega === "uber_direct" && (!ent.uber_direct || !quoteId))
        return NextResponse.json(
          { error: "Cotação do Uber envio inválida." },
          { status: 400 },
        );
      if (
        !ent.uber_direct &&
        !ent.ifood &&
        !ent.entrega_99 &&
        (!ent.propria || !cepNaFaixa(cep, ent))
      )
        return NextResponse.json(
          { error: "CEP fora da faixa de entrega da loja." },
          { status: 400 },
        );
    }
    const online = pagamentoOnline === true;
    if (
      (online && statusErro) ||
      !pagamentoPermitido(
        pag,
        statusPagamento ?? [],
        pagamento,
        online,
        tipoEntrega,
      )
    )
      return NextResponse.json(
        {
          error:
            "Forma de pagamento indisponível. Confira as opções habilitadas pela loja.",
        },
        { status: 400 },
      );
    let quoteServidor: any = null;
    if (tipoEntrega === "entrega" && (ent.ifood || ent.entrega_99))
      return NextResponse.json(
        {
          error:
            "O provedor de entrega integrado ainda não está disponível. Escolha outra forma de entrega.",
        },
        { status: 422 },
      );
    if (tipoEntrega === "entrega" && ent.uber_direct) {
      if (provedorEntrega !== "uber_direct" || !quoteId)
        return NextResponse.json(
          { error: "Calcule a entrega Uber." },
          { status: 400 },
        );
      const q = await db
        .from("uber_cotacoes")
        .select("quote_id,valor,destino,expira_em")
        .eq("quote_id", quoteId)
        .eq("empresa_id", empresaId)
        .is("pedido_id", null)
        .single();
      if (
        q.error ||
        !q.data ||
        q.data.destino !== String(endereco).trim() ||
        Date.parse(q.data.expira_em) <= Date.now()
      )
        return NextResponse.json(
          { error: "Cotação inválida ou expirada. Calcule novamente." },
          { status: 400 },
        );
      quoteServidor = q.data;
    }
    const taxa =
      tipoEntrega === "entrega"
        ? provedorEntrega === "uber_direct"
          ? Number(quoteServidor?.valor ?? 0)
          : Number(ent.taxa || 0)
        : 0;
    if (taxa < 0 || taxa > 10000)
      return NextResponse.json(
        { error: "Valor de entrega inválido." },
        { status: 400 },
      );
    const { data, error } = await db.rpc("criar_pedido_com_pagamento", {
      p_empresa_id: empresaId,
      p_online: online,
      p_dados: {
        p_chave: chaveSolicitacao ?? null,
        p_impressao: impressao,
        p_cliente: cliente ?? {},
        p_tipo_entrega: tipoEntrega,
        p_cep_entrega: cepEntrega ?? null,
        p_endereco_entrega: endereco ?? null,
        p_horario_retirada: null,
        p_taxa_entrega: taxa,
        p_forma_pagamento: pagamento,
        p_itens: itens.map((i: any) => ({
          produto_id: i.produtoId,
          variacao_id:
            !i.variacaoId ||
            i.variacaoId === "unico" ||
            i.variacaoId === "único"
              ? null
              : i.variacaoId,
          adicionais_ids: (i.adicionais ?? []).map((a: any) => a.id),
          quantidade: i.quantidade,
        })),
        p_usar_fidelidade: Boolean(usarFidelidade),
        p_observacoes: String(observacoes || " ")
          .trim()
          .slice(0, 500),
        p_precisa_troco: pagamento === "dinheiro" && Boolean(precisaTroco),
        p_troco_para: trocoPara ?? null,
        p_provedor_entrega:
          tipoEntrega === "entrega"
            ? ent.uber_direct
              ? "uber_direct"
              : "propria"
            : null,
      },
    });
    if (error)
      return NextResponse.json({ error: error.message }, { status: 400 });
    if (data?.id) {
      if (provedorEntrega === "uber_direct" && quoteId) {
        const entregaRegistrada = await db.from("entregas_integradas").insert({
          empresa_id: empresaId,
          pedido_id: data.id,
          provedor: "uber_direct",
          quote_id: String(quoteId),
          status: "cotado",
          valor_cotacao: taxa,
          moeda: "BRL",
          dados: { endereco_entrega: endereco },
        });
        if (entregaRegistrada.error)
          return NextResponse.json(
            {
              error:
                "Pedido criado, mas a cotação não foi registrada. Consulte o painel antes de repetir o pedido.",
              pedidoId: data.id,
            },
            { status: 503 },
          );
      }
    }
    return NextResponse.json(
      {
        ...data,
        ...(online
          ? { provedor_pagamento: provedorDisponivel(statusPagamento ?? []) }
          : {}),
      },
      { status: 201 },
    );
  } catch {
    return NextResponse.json({ error: "Requisição inválida" }, { status: 400 });
  }
}

