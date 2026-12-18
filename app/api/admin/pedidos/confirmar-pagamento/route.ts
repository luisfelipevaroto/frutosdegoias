import { NextResponse } from "next/server";
import { autorizarEmpresa } from "@/lib/admin-server";

export async function POST(req: Request) {
  try {
    const { empresaId, pedidoId } = await req.json();
    if (typeof empresaId !== "string" || typeof pedidoId !== "string" ||
        !/^[0-9a-f-]{36}$/i.test(pedidoId)) {
      return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
    }

    const auth = await autorizarEmpresa(req, empresaId);
    if (auth instanceof NextResponse) return auth;

    const { data: pedido, error: consultaErro } = await auth.db
      .from("pedidos")
      .select("id,empresa_id,forma_pagamento,provedor_pagamento,status_pagamento,status_pedido")
      .eq("id", pedidoId)
      .eq("empresa_id", empresaId)
      .maybeSingle();

    if (consultaErro) return NextResponse.json({ error: "Não foi possível consultar o pedido." }, { status: 503 });
    if (!pedido) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
    if (pedido.provedor_pagamento || !["pix", "dinheiro", "cartao"].includes(pedido.forma_pagamento)) {
      return NextResponse.json({ error: "Este pedido não aceita confirmação manual." }, { status: 409 });
    }
    if (pedido.status_pagamento === "pago") {
      return NextResponse.json({ error: "O recebimento deste pedido já foi confirmado." }, { status: 409 });
    }
    if (pedido.status_pedido === "cancelado") {
      return NextResponse.json({ error: "Não é possível confirmar o pagamento de um pedido cancelado." }, { status: 409 });
    }

    const { data: atualizado, error } = await auth.db
      .from("pedidos")
      .update({
        status_pagamento: "pago",
        pagamento_confirmado_em: new Date().toISOString(),
        pagamento_confirmado_por: auth.userId,
      })
      .eq("id", pedidoId)
      .eq("empresa_id", empresaId)
      .eq("status_pagamento", "pendente")
      .is("provedor_pagamento", null)
      .select("id")
      .maybeSingle();

    if (error) return NextResponse.json({ error: "Não foi possível registrar o recebimento. Verifique se a migração foi aplicada." }, { status: 503 });
    if (!atualizado) return NextResponse.json({ error: "O pedido foi atualizado por outro operador. Atualize a tela." }, { status: 409 });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Não foi possível confirmar o recebimento." }, { status: 400 });
  }
}
