import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { obterChavePublicaCartaoPagBank, renovarTokenPagBank } from "@/lib/pagbank/server";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) return NextResponse.json({ error: "Pagamento indisponível." }, { status: 503 });
    const empresaId = new URL(req.url).searchParams.get("empresaId");
    if (!empresaId || !/^[0-9a-f-]{36}$/i.test(empresaId)) {
      return NextResponse.json({ error: "Empresa inválida." }, { status: 400 });
    }
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });
    const [config, status, credential] = await Promise.all([
      db.from("configuracoes_loja").select("valor").eq("empresa_id", empresaId).eq("chave", "pagamentos").maybeSingle(),
      db.rpc("status_pagamento_online", { p_empresa_id: empresaId }),
      db.from("integracoes_credenciais").select("ambiente,credenciais").eq("empresa_id", empresaId)
        .eq("provedor", "pagbank").eq("pagamento_conectado", true).maybeSingle(),
    ]);
    const active = (status.data || []).some((row: any) => row.provedor === "pagbank" && row.ativo);
    if (config.error || status.error || credential.error || !active || config.data?.valor?.cartao_online !== true || !credential.data) {
      return NextResponse.json({ error: "Cartão PagBank indisponível para esta loja." }, { status: 409 });
    }
    const ambiente = credential.data.ambiente === "producao" ? "producao" : "sandbox";
    let stored = (credential.data.credenciais || {}) as { token?: string; refresh_token?: string; expires_at?: string; oauth?: boolean };
    if (stored.oauth && stored.refresh_token && stored.expires_at && Date.parse(stored.expires_at) <= Date.now() + 120000) {
      const fresh = await renovarTokenPagBank(stored.refresh_token, ambiente);
      const seconds = Number(fresh.expires_in);
      stored = {
        ...stored, token: fresh.access_token, refresh_token: fresh.refresh_token,
        expires_at: Number.isFinite(seconds) && seconds > 0 ? new Date(Date.now() + seconds * 1000).toISOString() : null as any,
      };
      const saved = await db.from("integracoes_credenciais").update({ credenciais: stored, atualizado_em: new Date().toISOString() })
        .eq("empresa_id", empresaId).eq("provedor", "pagbank").eq("pagamento_conectado", true);
      if (saved.error) return NextResponse.json({ error: "Não foi possível atualizar a autorização PagBank." }, { status: 503 });
    }
    if (!stored.token) return NextResponse.json({ error: "Credencial PagBank ausente." }, { status: 503 });
    const publicKey = await obterChavePublicaCartaoPagBank({ token: stored.token, ambiente });
    return NextResponse.json({ publicKey });
  } catch {
    return NextResponse.json({ error: "Não foi possível preparar o cartão PagBank." }, { status: 502 });
  }
}
