import 'server-only';

export const uuidValido = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);

export function ambienteIFoodCentral() {
  const ambiente = process.env.IFOOD_CENTRAL_AMBIENTE;
  if (ambiente !== 'teste' && ambiente !== 'producao') return null;
  if (ambiente === 'producao' && process.env.VERCEL_ENV !== 'production') return null;
  if (!process.env.IFOOD_CENTRAL_CLIENT_ID?.trim() || !process.env.IFOOD_CENTRAL_CLIENT_SECRET?.trim()) return null;
  return ambiente;
}

// A token can authorize many stores. Only a server-side, superadmin-managed
// mapping is accepted, never a merchant ID supplied by the tenant.
export async function verificarMerchantIFood(merchantId: string) {
  if (!uuidValido(merchantId) || !ambienteIFoodCentral()) throw new Error('Aplicação central do iFood ainda não configurada neste ambiente.');
  const body = new URLSearchParams({
    grantType: 'client_credentials',
    clientId: process.env.IFOOD_CENTRAL_CLIENT_ID!,
    clientSecret: process.env.IFOOD_CENTRAL_CLIENT_SECRET!,
  });
  const tokenResponse = await fetch('https://merchant-api.ifood.com.br/authentication/v1.0/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body, cache: 'no-store', signal: AbortSignal.timeout(15000)
  });
  const token = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || typeof token.accessToken !== 'string') throw new Error('Não foi possível autenticar a aplicação central do iFood. Fale com o suporte.');
  const response = await fetch('https://merchant-api.ifood.com.br/merchant/v1.0/merchants/' + encodeURIComponent(merchantId), {
    headers: { Authorization: 'Bearer ' + token.accessToken, Accept: 'application/json' },
    cache: 'no-store', signal: AbortSignal.timeout(15000)
  });
  if (response.status === 401 || response.status === 403 || response.status === 404)
    throw new Error('A loja ainda não autorizou nossa aplicação, ou o vínculo precisa ser conferido pelo suporte.');
  if (!response.ok) throw new Error('Não foi possível consultar a loja no iFood. Tente novamente.');
  const data = await response.json();
  if (typeof data.id !== 'string' || data.id.toLowerCase() !== merchantId.toLowerCase())
    throw new Error('O iFood retornou uma loja diferente do vínculo cadastrado.');
  return { nome: typeof data.name === 'string' ? data.name.slice(0, 120) : 'Loja autorizada' };
}
