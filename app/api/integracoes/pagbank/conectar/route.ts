import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

export async function POST(req: Request) {
  try {
    const authorization = req.headers.get("authorization");
    if (!authorization) return NextResponse.json({ error: "Sessão administrativa não encontrada." }, { status: 401 });

    const clientId = process.env.PAGBANK_CLIENT_ID;
    const redirectUri = process.env.PAGBANK_REDIRECT_URI;
    const environment = process.env.PAGBANK_ENV === "producao" ? "producao" : "sandbox";
    if (!clientId || !redirectUri || !process.env.PAGBANK_CLIENT_SECRET || !process.env.PAGBANK_CONNECT_AUTH_TOKEN) {
      return NextResponse.json({ error: "Connect PagBank não configurado no servidor. Verifique as variáveis PAGBANK_CLIENT_ID, PAGBANK_CLIENT_SECRET, PAGBANK_CONNECT_AUTH_TOKEN e PAGBANK_REDIRECT_URI." }, { status: 503 });
    }

    const { empresaId } = await req.json();
    if (typeof empresaId !== "string" || !/^[0-9a-f-]{36}$/i.test(empresaId)) {
      return NextResponse.json({ error: "Empresa inválida." }, { status: 400 });
    }

    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sessão inválida." }, { status: 401 });

    const current = await sb.rpc("status_credencial_pagamento", { p_empresa_id: empresaId });
    if (current.error) return NextResponse.json({ error: "Não foi possível verificar o provedor atual." }, { status: 503 });
    if (current.data?.some((row: any) => row.provedor === "mercado_pago" && row.configurado)) {
      return NextResponse.json({ error: "Desconecte o Mercado Pago antes de conectar o PagBank." }, { status: 409 });
    }

    const state = crypto.randomBytes(32).toString("hex");
    const { error } = await sb.rpc("criar_estado_oauth_pagbank", { p_empresa_id: empresaId, p_state: state });
    if (error) return NextResponse.json({ error: error.message }, { status: 403 });

    const base = environment === "producao"
      ? "https://connect.pagbank.com.br/oauth2/authorize"
      : "https://connect.sandbox.pagbank.com.br/oauth2/authorize";
    const url = new URL(base);
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("scope", "payments.read+payments.create+payments.refund+accounts.read");
    url.searchParams.set("state", state);
    return NextResponse.json({ url: url.toString() });
  } catch {
    return NextResponse.json({ error: "Não foi possível iniciar a conexão PagBank." }, { status: 400 });
  }
}
