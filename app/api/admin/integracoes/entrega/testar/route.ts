import { NextResponse } from 'next/server';
import { autorizarEmpresa } from '@/lib/admin-server';
import { chamarUber, enderecoLoja, tokenUber } from '@/lib/uber-server';
import { telefoneUber } from '@/lib/entregas';
import { ambienteIFoodCentral, uuidValido, verificarMerchantIFood } from '@/lib/ifood-central';
export const runtime = 'nodejs';
export const maxDuration = 60;
const resposta = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
export async function POST(req: Request) {
  try {
    const input = await req.json().catch(() => null);
    if (!uuidValido(input?.empresaId) || !['uber_direct', 'ifood'].includes(input?.provedor))
      return resposta({ error: 'Solicitação inválida.' }, 400);
    const auth = await autorizarEmpresa(req, input.empresaId);
    if (auth instanceof NextResponse) return auth;
    const { db } = auth;
    const modulo = await db.rpc('modulo_empresa_ativo', { p_empresa_id: input.empresaId, p_chave: 'entrega_integrada' });
    if (modulo.error || modulo.data !== true) return resposta({ error: 'Módulo de entrega integrada não liberado.' }, 403);
    if (input.provedor === 'ifood') {
      const ambiente = ambienteIFoodCentral();
      if (!ambiente) return resposta({ error: 'A aplicação central do iFood ainda está em preparação. Fale com o suporte.' }, 409);
      const vinculo = await db.from('ifood_vinculos').select('merchant_id').eq('empresa_id', input.empresaId).maybeSingle();
      if (vinculo.error || !vinculo.data) return resposta({ error: 'Solicite ao suporte o vínculo da sua loja iFood.' }, 409);
      const loja = await verificarMerchantIFood(vinculo.data.merchant_id);
      return resposta({ ok: true, ambiente, nome: loja.nome, mensagem: 'Autorização iFood confirmada. O despacho permanece em homologação.' });
    }
    const destino = typeof input.destino === 'string' ? input.destino.trim() : '';
    if (destino.length < 12 || destino.length > 400) return resposta({ error: 'Informe um endereço completo para simular o frete.' }, 400);
    const [loja, credencial] = await Promise.all([
      db.from('empresas').select('endereco,cidade,estado,cep,telefone,whatsapp').eq('id', input.empresaId).eq('ativo', true).maybeSingle(),
      db.rpc('credencial_uber_direct_backend', { p_empresa_id: input.empresaId })
    ]);
    if (loja.error || !loja.data || credencial.error) return resposta({ error: 'Não foi possível consultar a configuração da loja.' }, 409);
    const cred = Array.isArray(credencial.data) ? credencial.data[0] : credencial.data;
    if (!cred) return resposta({ error: 'Salve as credenciais Uber primeiro.' }, 409);
    const origem = enderecoLoja(loja.data);
    telefoneUber(loja.data.telefone || loja.data.whatsapp);
    // Read-only simulation: quote endpoint only, never create a delivery.
    const result = await chamarUber(cred, await tokenUber(cred), 'delivery_quotes', { pickup_address: origem, dropoff_address: destino });
    const q = result.body;
    if (!result.ok || typeof q.id !== 'string' || !q.id.startsWith('dqt_') || !Number.isInteger(q.fee) || q.fee < 0 ||
      String(q.currency).toUpperCase() !== 'BRL' || !Number.isFinite(Date.parse(q.expires)) || Date.parse(q.expires) <= Date.now())
      return resposta({ error: 'A Uber não retornou uma cotação válida. Confira a conta, os endereços e a cobertura.' }, 422);
    return resposta({ ok: true, ambiente: cred.ambiente, valor: q.fee / 100, expiraEm: q.expires, mensagem: 'Cotação confirmada. Nenhuma corrida foi solicitada. O recebimento do webhook ainda precisa ser validado em teste.' });
  } catch (error) {
    // Existing Uber helpers emit controlled configuration errors; never expose provider bodies or secrets.
    const message = error instanceof Error ? error.message : '';
    const permitidas = ['Complete as credenciais', 'O piloto aceita', 'A Uber recusou', 'Complete endereço', 'A loja ainda não autorizou', 'A aplicação central', 'Não foi possível autenticar a aplicação central', 'Não foi possível consultar a loja no iFood', 'O iFood retornou'];
    return resposta({ error: permitidas.some(p => message.startsWith(p)) ? message : 'Não foi possível testar a integração. Confira os dados e tente novamente.' }, 422);
  }
}
