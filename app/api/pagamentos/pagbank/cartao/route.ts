import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { criarPedidoPagBank, renovarTokenPagBank, PagBankApiError } from "@/lib/pagbank/server";
import { pagamentoPermitido } from "@/lib/pagamentos";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let ambiente: "producao" | "sandbox" = "sandbox";
  try {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) return NextResponse.json({ error: "Pagamento indisponível." }, { status: 503 });
    const { pedidoId, email, encryptedCard, holder, installments = 1 } = await req.json();
    if (!/^[0-9a-f-]{36}$/i.test(String(pedidoId || "")) ||
        !/^\S+@\S+\.\S+$/.test(String(email || "").trim()) ||
        typeof encryptedCard !== "string" || encryptedCard.length < 100 || encryptedCard.length > 12000 ||
        typeof holder !== "string" || holder.trim().length < 3 || holder.trim().length > 100 ||
        !Number.isInteger(installments) || installments !== 1) {
      return NextResponse.json({ error: "Confira os dados do cartão e do comprador." }, { status: 400 });
    }

    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });
    const { data: pedido, error: pedidoError } = await db.from("pedidos")
      .select("id,numero,empresa_id,cliente_id,valor_total,status_pagamento,status_pedido,forma_pagamento,provedor_pagamento,pagamento_externo_id,clientes(nome,cpf,telefone,whatsapp)")
      .eq("id", pedidoId).single();
    if (pedidoError || !pedido || pedido.provedor_pagamento !== "pagbank" || pedido.forma_pagamento !== "cartao" ||
        pedido.status_pagamento === "cancelado" || pedido.status_pedido === "cancelado") {
      return NextResponse.json({ error: "Pedido indisponível para cartão PagBank." }, { status: 409 });
    }
    // Se o navegador perdeu a resposta depois de a cobrança ser criada, não tente
    // reutilizar o cartão criptografado: devolva o estado já persistido no pedido.
    if (pedido.pagamento_externo_id) {
      return NextResponse.json({
        orderId: pedido.pagamento_externo_id,
        status: pedido.status_pagamento,
        pedidoNumero: pedido.numero,
        recuperado: true,
        mensagem: pedido.status_pagamento === "pago" ? "Pagamento aprovado." :
          pedido.status_pagamento === "recusado" ? "O PagBank não aprovou o cartão." :
          "Pagamento enviado e aguardando confirmação.",
      });
    }
    if (pedido.status_pagamento !== "pendente") {
      return NextResponse.json({ error: "Pedido não está pendente de pagamento." }, { status: 409 });
    }

    const [config, status, credential] = await Promise.all([
      db.from("configuracoes_loja").select("valor").eq("empresa_id", pedido.empresa_id).eq("chave", "pagamentos").maybeSingle(),
      db.rpc("status_pagamento_online", { p_empresa_id: pedido.empresa_id }),
      db.from("integracoes_credenciais").select("ambiente,credenciais").eq("empresa_id", pedido.empresa_id)
        .eq("provedor", "pagbank").eq("pagamento_conectado", true).maybeSingle(),
    ]);
    if (config.error || status.error || credential.error ||
        !pagamentoPermitido(config.data?.valor, status.data || [], "cartao", true) || !credential.data) {
      return NextResponse.json({ error: "Cartão PagBank não está ativo para esta loja." }, { status: 409 });
    }

    ambiente = credential.data.ambiente === "producao" ? "producao" : "sandbox";
    let stored = (credential.data.credenciais || {}) as { token?: string; refresh_token?: string; expires_at?: string; oauth?: boolean };
    if (stored.oauth && stored.refresh_token && stored.expires_at && Date.parse(stored.expires_at) <= Date.now() + 120000) {
      const fresh = await renovarTokenPagBank(stored.refresh_token, ambiente);
      const seconds = Number(fresh.expires_in);
      stored = {
        ...stored, token: fresh.access_token, refresh_token: fresh.refresh_token,
        expires_at: Number.isFinite(seconds) && seconds > 0 ? new Date(Date.now() + seconds * 1000).toISOString() : null as any,
      };
      const saved = await db.from("integracoes_credenciais").update({ credenciais: stored, atualizado_em: new Date().toISOString() })
        .eq("empresa_id", pedido.empresa_id).eq("provedor", "pagbank").eq("pagamento_conectado", true);
      if (saved.error) return NextResponse.json({ error: "Não foi possível atualizar a autorização PagBank." }, { status: 503 });
    }
    if (!stored.token) return NextResponse.json({ error: "Credencial PagBank ausente." }, { status: 503 });

    const cliente = Array.isArray(pedido.clientes) ? pedido.clientes[0] : pedido.clientes;
    const cpf = String(cliente?.cpf || "").replace(/\D/g, "");
    if (cpf.length !== 11) return NextResponse.json({ error: "Atualize o CPF do cadastro antes de pagar com cartão." }, { status: 400 });
    const telefone = String(cliente?.whatsapp || cliente?.telefone || "").replace(/\D/g, "");
    const phones = telefone.length >= 10 ? [{
      country: "55", area: telefone.slice(0, 2), number: telefone.slice(2), type: "MOBILE",
    }] : undefined;
    const valor = Math.round(Number(pedido.valor_total) * 100);
    if (!Number.isSafeInteger(valor) || valor < 100) {
      return NextResponse.json({ error: "O PagBank exige pagamento mínimo de R$ 1,00." }, { status: 400 });
    }

    const order = await criarPedidoPagBank<any>({ token: stored.token, ambiente }, {
      reference_id: pedido.id,
      customer: {
        name: String(cliente?.nome || holder).slice(0, 100),
        email: String(email).trim(),
        tax_id: cpf,
        ...(phones ? { phones } : {}),
      },
      items: [{
        reference_id: pedido.id,
        name: `Pedido #${pedido.numero}`,
        quantity: 1,
        unit_amount: valor,
      }],
      notification_urls: [new URL("/api/pagamentos/pagbank/webhook", req.url).toString()],
      charges: [{
        reference_id: pedido.id,
        description: `Pedido #${pedido.numero}`,
        amount: { value: valor, currency: "BRL" },
        payment_method: {
          type: "CREDIT_CARD",
          installments,
          capture: true,
          card: { encrypted: encryptedCard, store: false },
          holder: { name: holder.trim(), tax_id: cpf },
        },
      }],
    }, pedido.id);

    const charge = order.charges?.[0];
    if (!/^ORDE_[a-zA-Z0-9-]+$/.test(String(order.id || "")) || order.reference_id !== pedido.id ||
        !charge || Number(charge.amount?.value) !== valor) {
      return NextResponse.json({ error: "PagBank retornou uma cobrança divergente. Consulte a loja antes de tentar novamente." }, { status: 502 });
    }
    const statusPagamento = charge.status === "PAID" ? "pago" : charge.status === "DECLINED" ? "recusado" : "pendente";
    const saved = await db.from("pedidos").update({
      pagamento_externo_id: order.id,
      provedor_pagamento: "pagbank",
      status_pagamento: statusPagamento,
    }).eq("id", pedido.id).eq("empresa_id", pedido.empresa_id)
      .eq("status_pagamento", "pendente").is("pagamento_externo_id", null).select("id");
    if (saved.error || !saved.data?.length) {
      return NextResponse.json({ error: "Pagamento enviado, mas não foi possível atualizar o pedido. Entre em contato com a loja antes de tentar novamente." }, { status: 503 });
    }
    return NextResponse.json({
      orderId: order.id,
      status: statusPagamento,
      pedidoNumero: pedido.numero,
      mensagem: statusPagamento === "pago" ? "Pagamento aprovado." :
        statusPagamento === "recusado" ? "O PagBank não aprovou o cartão. Tente outro meio de pagamento." :
        "Pagamento enviado e aguardando confirmação.",
    });
  } catch (error) {
    if (error instanceof PagBankApiError) {
      console.error("PagBank cartão gateway HTTP", error.status);
      return NextResponse.json({
        error: error.status === 401 ? "PagBank recusou a autorização da conta." :
          error.status === 400 || error.status === 422 ? "PagBank recusou os dados do cartão ou do pedido. Confira os dados e tente outro cartão." :
          "Não foi possível concluir o pagamento no PagBank.",
      }, { status: 502 });
    }
    console.error("PagBank cartão falha", error instanceof Error ? error.name : "erro desconhecido");
    return NextResponse.json({ error: "Falha técnica ao processar o cartão PagBank." }, { status: 502 });
  }
}
