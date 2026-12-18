"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {getEmpresaAdminAtual} from '@/lib/empresa-admin';
import TesteEntrega from '@/components/TesteEntrega';

export default function IFood(){
 const router=useRouter();
 const [empresaId,setEmpresaId]=useState(''),[empresaNome,setEmpresaNome]=useState(''),[status,setStatus]=useState<any>(null),[msg,setMsg]=useState(''),[ocupado,setOcupado]=useState(false);
 useEffect(()=>{async function carregar(){
  try{
   const {data:{user}}=await supabase.auth.getUser();if(!user){router.replace('/admin/login');return}
   const e=await getEmpresaAdminAtual(user.id);if(!e){setMsg('Sem acesso a esta empresa.');return}
   const {data:liberado,error:modErro}=await supabase.rpc('modulo_empresa_ativo',{p_empresa_id:e.id,p_chave:'entrega_integrada'});
   if(modErro||!liberado){router.replace('/admin/integracoes?modulo=entrega_integrada');return}
   setEmpresaId(e.id);setEmpresaNome(e.nome);
   const {data}=await supabase.rpc('status_credencial_ifood',{p_empresa_id:e.id});setStatus(data?.[0]||null);
  }catch{setMsg('Não foi possível consultar a empresa.')}
 }void carregar()},[]);
 async function desconectarLegado(){
  if(!confirm('Remover as credenciais iFood antigas desta empresa? Esta ação não altera o vínculo central.'))return;
  setOcupado(true);
  try{const {error}=await supabase.rpc('desconectar_ifood',{p_empresa_id:empresaId});if(error)throw Error('Não foi possível desconectar.');setStatus(null);setMsg('Credenciais antigas desconectadas.');}catch(e){setMsg(e instanceof Error?e.message:'Não foi possível desconectar.')}finally{setOcupado(false)}
 }
 return <main className="min-h-screen bg-neutral-50 p-4"><div className="mx-auto max-w-3xl">
  <Link href="/admin/integracoes" className="text-sm text-brand-700">← Integrações</Link>
  <div className="mt-3 flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-bold">iFood · Entrega Sob Demanda</h1><p className="text-sm text-neutral-500">{empresaNome}</p></div><span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Em homologação</span></div>
  <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Prepare a autorização da sua loja. A solicitação de entregadores e a ativação no checkout ainda não estão disponíveis.</p>
  {msg&&<p role="status" className="mt-4 rounded-xl border bg-white p-3 text-sm">{msg}</p>}
  <section className="mt-5 rounded-2xl border bg-white p-5"><h2 className="font-bold">1. Ative o serviço de Entrega Sob Demanda</h2><p className="mt-2 text-sm text-neutral-600">Acesse o Portal do Parceiro do iFood, procure o serviço de entrega para pedidos feitos fora do aplicativo e confirme a contratação e a disponibilidade para sua loja.</p><a href="https://portal.ifood.com.br/" target="_blank" rel="noopener noreferrer" className="mt-4 inline-block rounded-lg border border-brand-700 px-4 py-2.5 text-sm font-bold text-brand-700">Abrir Portal do Parceiro ↗</a></section>
  <section className="mt-5 rounded-2xl border bg-white p-5"><h2 className="font-bold">2. Autorize nossa aplicação</h2><p className="mt-2 text-sm text-neutral-600">Informe ao suporte qual é sua loja iFood. Assim que o vínculo for preparado e a aplicação estiver homologada, a solicitação de acesso deverá ser autorizada no Portal do Parceiro. Você não precisa criar sua própria aplicação de desenvolvedor nem copiar chaves secretas.</p></section>
  <TesteEntrega empresaId={empresaId} provedor="ifood"/>
  {status&&<details className="mt-5 rounded-2xl border bg-white p-5"><summary className="font-bold text-sm">Credenciais anteriores cadastradas</summary><p className="mt-3 text-sm text-neutral-600">A configuração anterior permanece salva, mas não comprova autorização da aplicação central. Somente remova se não precisar mais dela.</p><button type="button" onClick={desconectarLegado} disabled={ocupado} className="mt-3 rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700">Desconectar credenciais antigas</button></details>}
 </div></main>
}
