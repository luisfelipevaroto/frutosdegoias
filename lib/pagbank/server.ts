/**
 * Cliente server-side isolado do PagBank.
 * Usado exclusivamente por rotas server-side; nunca importe em componentes client-side.
 * Nunca importe em componentes client-side.
 */
export type PagBankAmbiente = "sandbox" | "producao";
export type PagBankCredenciais = { token: string; ambiente: PagBankAmbiente };
export type PagBankPedido = Record<string, unknown>;

const BASES: Record<PagBankAmbiente, string> = {
  sandbox: "https://sandbox.api.pagseguro.com",
  producao: "https://api.pagseguro.com",
};

export class PagBankApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly liberacaoNecessaria = false) {
    super(message);
    this.name = "PagBankApiError";
  }
}

export async function pagBankRequest<T>(
  credenciais: PagBankCredenciais,
  caminho: string,
  opcoes: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string } = {},
): Promise<T> {
  if (!credenciais.token?.trim()) throw new Error("Token PagBank não configurado");
  if (!Object.prototype.hasOwnProperty.call(BASES, credenciais.ambiente))
    throw new Error("Ambiente PagBank inválido");
  if (!/^\/(orders|charges|public-keys)(\/[-a-zA-Z0-9_]+)*$/.test(caminho))
    throw new Error("Caminho PagBank não permitido");
  const headers: Record<string, string> = {
    Authorization: `Bearer ${credenciais.token}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (opcoes.idempotencyKey) headers["x-idempotency-key"] = opcoes.idempotencyKey;
  const resposta = await fetch(`${BASES[credenciais.ambiente]}${caminho}`, {
    method: opcoes.method ?? "GET",
    headers,
    body: opcoes.body === undefined ? undefined : JSON.stringify(opcoes.body),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!resposta.ok) {
    // Classifique a recusa sem armazenar ou expor o corpo, que pode conter dados pessoais.
    let liberacaoNecessaria = false;
    try {
      const dados = await resposta.json();
      liberacaoNecessaria = Array.isArray(dados?.error_messages) && dados.error_messages.some(
        (erro: { error?: unknown; code?: unknown; description?: unknown }) =>
          [erro.error, erro.code, erro.description].some(valor =>
            typeof valor === "string" && /(?:allowlist|whitelist)[_ ](?:access[_ ])?required/i.test(valor)
          ),
      );
    } catch {}
    throw new PagBankApiError(resposta.status, `PagBank retornou HTTP ${resposta.status}`, liberacaoNecessaria);
  }
  return (await resposta.json()) as T;
}

export function criarPedidoPagBank<T = unknown>(credenciais: PagBankCredenciais, pedido: PagBankPedido, chaveIdempotencia: string) {
  if (!chaveIdempotencia.trim()) throw new Error("Chave de idempotência obrigatória");
  return pagBankRequest<T>(credenciais, "/orders", { method: "POST", body: pedido, idempotencyKey: chaveIdempotencia });
}

export function consultarPedidoPagBank<T = unknown>(credenciais: PagBankCredenciais, id: string) {
  if (!/^ORDE_[a-zA-Z0-9-]+$/.test(id)) throw new Error("ID de pedido PagBank inválido");
  return pagBankRequest<T>(credenciais, `/orders/${id}`);
}


export type PagBankOAuthTokens = {
  access_token: string;
  refresh_token: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
};

export async function renovarTokenPagBank(refreshToken: string, ambiente: PagBankAmbiente): Promise<PagBankOAuthTokens> {
  const clientId = process.env.PAGBANK_CLIENT_ID;
  const clientSecret = process.env.PAGBANK_CLIENT_SECRET;
  const platformToken = process.env.PAGBANK_CONNECT_AUTH_TOKEN;
  if (!refreshToken || !clientId || !clientSecret || !platformToken) {
    throw new Error("Credenciais da plataforma PagBank Connect incompletas.");
  }
  const response = await fetch(`${BASES[ambiente]}/oauth2/refresh`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${platformToken}`,
      X_CLIENT_ID: clientId,
      X_CLIENT_SECRET: clientSecret,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ grant_type: "refresh_token", refresh_token: refreshToken }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.access_token !== "string" || typeof data?.refresh_token !== "string" ||
      !Number.isFinite(Number(data?.expires_in)) || Number(data?.expires_in) <= 0) {
    throw new PagBankApiError(response.status, "Não foi possível renovar a autorização PagBank.");
  }
  return data as PagBankOAuthTokens;
}


export async function obterChavePublicaCartaoPagBank(credenciais: PagBankCredenciais): Promise<string> {
  try {
    const existente = await pagBankRequest<{ public_key?: string }>(credenciais, "/public-keys/card");
    if (typeof existente.public_key === "string" && existente.public_key.trim()) return existente.public_key;
  } catch (erro) {
    if (!(erro instanceof PagBankApiError) || erro.status !== 404) throw erro;
  }
  const criada = await pagBankRequest<{ public_key?: string }>(credenciais, "/public-keys", {
    method: "POST",
    body: { type: "card" },
  });
  if (typeof criada.public_key !== "string" || !criada.public_key.trim()) {
    throw new Error("PagBank não retornou a chave pública de cartão.");
  }
  return criada.public_key;
}
