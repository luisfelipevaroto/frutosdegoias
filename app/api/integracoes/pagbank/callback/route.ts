import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const incoming = new URL(req.url);
  const appUrl = process.env.PAGBANK_APP_URL || incoming.origin;
  const destination = new URL("/admin/integracoes", appUrl);
  const denied = incoming.searchParams.get("error");
  const code = incoming.searchParams.get("code");
  const state = incoming.searchParams.get("state");

  try {
    if (denied) throw new Error("Autorização recusada pelo usuário.");
    if (!code || !state || !/^[a-f0-9]{64}$/i.test(state)) throw new Error("Autorização incompleta.");

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const clientId = process.env.PAGBANK_CLIENT_ID;
    const clientSecret = process.env.PAGBANK_CLIENT_SECRET;
    const platformToken = process.env.PAGBANK_CONNECT_AUTH_TOKEN;
    const redirectUri = process.env.PAGBANK_REDIRECT_URI;
    const environment = process.env.PAGBANK_ENV === "producao" ? "producao" : "sandbox";
    if (!serviceKey || !clientId || !clientSecret || !platformToken || !redirectUri) {
      throw new Error("Connect PagBank não configurado no servidor.");
    }

    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false } });
    const { data: oauthState, error: stateError } = await db.from("oauth_estados")
      .select("id,empresa_id")
      .eq("state", state)
      .eq("provedor", "pagbank")
      .is("usado_em", null)
      .gt("expira_em", new Date().toISOString())
      .maybeSingle();
    if (stateError || !oauthState) throw new Error("Autorização inválida ou expirada.");

    const existing = await db.from("integracoes_credenciais")
      .select("provedor")
      .eq("empresa_id", oauthState.empresa_id)
      .eq("provedor", "mercado_pago")
      .eq("pagamento_conectado", true)
      .maybeSingle();
    if (existing.error) throw new Error("Não foi possível validar o gateway atual.");
    if (existing.data) throw new Error("Desconecte o Mercado Pago antes de conectar o PagBank.");

    const apiBase = environment === "producao" ? "https://api.pagseguro.com" : "https://sandbox.api.pagseguro.com";
    const response = await fetch(apiBase + "/oauth2/token", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${platformToken}`,
        X_CLIENT_ID: clientId,
        X_CLIENT_SECRET: clientSecret,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ grant_type: "authorization_code", code, redirect_uri: redirectUri }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const tokens = await response.json();
    if (!response.ok || typeof tokens?.access_token !== "string" || typeof tokens?.refresh_token !== "string") {
      throw new Error("PagBank não concluiu a troca do código OAuth por tokens.");
    }

    const expiresIn = Number(tokens.expires_in);
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new Error("PagBank não informou a validade do access token.");
    }
    const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
    const { error: saveError } = await db.from("integracoes_credenciais").upsert({
      empresa_id: oauthState.empresa_id,
      provedor: "pagbank",
      ambiente: environment === "producao" ? "producao" : "teste",
      pagamento_conectado: true,
      credenciais: {
        token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_at: expiresAt,
        token_type: tokens.token_type || "Bearer",
        scope: tokens.scope || null,
        account_id: tokens.account_id || null,
        oauth: true,
      },
      atualizado_em: new Date().toISOString(),
    }, { onConflict: "empresa_id,provedor" });
    if (saveError) throw new Error("Não foi possível salvar a conexão PagBank.");

    const { error: activationError } = await db.from("integracoes_empresa").upsert({
      empresa_id: oauthState.empresa_id,
      tipo: "pagamento",
      provedor: "pagbank",
      ativo: true,
      configuracoes: { modo: "orders_api", oauth: true },
    }, { onConflict: "empresa_id,tipo,provedor" });
    if (activationError) throw new Error("A conta foi autorizada, mas não foi possível ativar o gateway.");

    const { error: consumeError } = await db.from("oauth_estados")
      .update({ usado_em: new Date().toISOString() })
      .eq("id", oauthState.id)
      .is("usado_em", null);
    if (consumeError) throw new Error("Não foi possível concluir o estado da autorização.");

    destination.searchParams.set("pb", "conectado");
  } catch {
    destination.searchParams.set("pb", "erro");
  }
  return NextResponse.redirect(destination);
}
