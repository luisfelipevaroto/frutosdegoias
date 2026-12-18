import { NextResponse } from 'next/server';
import { autorizarSuperadmin, resposta } from '@/lib/superadmin-server';
import { ambienteIFoodCentral, uuidValido } from '@/lib/ifood-central';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const access = await autorizarSuperadmin(req);
  if (access instanceof NextResponse) return access;
  const empresaId = new URL(req.url).searchParams.get('empresaId');
  if (!uuidValido(empresaId)) return resposta({ error: 'Empresa inválida.' }, 400);
  const result = await access.db.from('ifood_vinculos').select('merchant_id').eq('empresa_id', empresaId).maybeSingle();
  if (result.error) return resposta({ error: 'Vínculos iFood ainda indisponíveis. Verifique a migração.' }, 503);
  return resposta({ merchantId: result.data?.merchant_id ?? '', ambiente: ambienteIFoodCentral() });
}
export async function POST(req: Request) {
  const access = await autorizarSuperadmin(req);
  if (access instanceof NextResponse) return access;
  const input = await req.json().catch(() => null);
  if (!uuidValido(input?.empresaId) || !uuidValido(input?.merchantId)) return resposta({ error: 'Informe um Merchant ID válido.' }, 400);
  const empresa = await access.db.from('empresas').select('id').eq('id', input.empresaId).maybeSingle();
  if (empresa.error || !empresa.data) return resposta({ error: 'Empresa não encontrada.' }, 404);
  const result = await access.db.from('ifood_vinculos').upsert({
    empresa_id: input.empresaId, merchant_id: input.merchantId.toLowerCase(), atualizado_em: new Date().toISOString()
  }, { onConflict: 'empresa_id' });
  if (result.error) return resposta({ error: result.error.code === '23505' ? 'Esta loja iFood já está vinculada a outra empresa.' : 'Não foi possível salvar o vínculo.' }, 409);
  return resposta({ ok: true });
}
export async function DELETE(req: Request) {
  const access = await autorizarSuperadmin(req);
  if (access instanceof NextResponse) return access;
  const empresaId = new URL(req.url).searchParams.get('empresaId');
  if (!uuidValido(empresaId)) return resposta({ error: 'Empresa inválida.' }, 400);
  const result = await access.db.from('ifood_vinculos').delete().eq('empresa_id', empresaId);
  if (result.error) return resposta({ error: 'Não foi possível remover o vínculo.' }, 503);
  return resposta({ ok: true });
}
