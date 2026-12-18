"use client";
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {supabase} from '@/lib/supabase';
import {getEmpresaAdminAtual} from '@/lib/empresa-admin';
import TesteEntrega from '@/components/TesteEntrega';

const vazio={ambiente:'teste',customer_id:'',client_id:'',client_secret:'',webhook_signing_key:''};
const campo='mt-1 w-full rounded-lg border p-2.5 text-sm text-neutral-900';
export default function UberDirect(){
 const router=useRouter();
 const [empresaId,setEmpresaId]=useState(''),[empresaNome,setEmpresaNome]=useState(''),[status,setStatus]=useState<any>(null),[msg,setMsg]=useState(''),[salvando,setSalvando]=useState(false),[carregando,setCarregando]=useState(true),[form,setForm]=useState(vazio),[webhookUrl,setWebhookUrl]=useState('');
 const [versao,setVersao]=useState(0);
 async function carregar(id?:string){
  let eid=id||empresaId;
  try{
   if(!eid){const {data:{user}}=await supabase.auth.getUser();if(!user){router.replace('/admin/login');return}const e=await getEmpresaAdminAtual(user.id);if(!e){setMsg('Sem acesso a esta empresa.');return}eid=e.id;setEmpresaId(eid);setEmpresaNome(e.nome)}
   const {data:liberado,error:modErro}=await supabase.rpc('modulo_empresa_ativo',{p_empresa_id:eid,p_chave:'entrega_integrada'});
   if(modErro||!liberado){router.replace('/admin/integracoes?modulo=entrega_integrada');return}
   const {data,error}=await supabase.rpc('status_credencial_uber_direct',{p_empresa_id:eid});if(error)throw Error('Não foi possível consultar as credenciais Uber.');
   const st=data?.[0]||null;setStatus(st);
   setForm(st?{ambiente:st.ambiente||'teste',customer_id:st.customer_id||'',client_id:st.client_id||'',client_secret:'',webhook_signing_key:''}:vazio);
  }catch(e){setMsg(e instanceof Error?e.message:'Configuração indisponível.')}finally{setCarregando(false)}
 }
 useEffect(()=>{setWebhookUrl(window.location.origin+'/api/integracoes/uber-direct/webhook');void carregar()},[]);
 async function salvar(){
  if(!form.customer_id.trim()||!form.client_id.trim()||!form.client_secret.trim()||!form.webhook_signing_key.trim())return setMsg('Informe os quatro dados da API. Para atualizar, copie novamente o Client Secret e a chave do webhook.');
  setSalvando(true);setMsg('');
  try{
   const {error}=await supabase.rpc('salvar_credencial_uber_direct',{p_empresa_id:empresaId,p_ambiente:form.ambiente,p_customer_id:form.customer_id.trim(),p_client_id:form.client_id.trim(),p_client_secret:form.client_secret.trim(),p_webhook_signing_key:form.webhook_signing_key.trim()});
   if(error)throw Error('Não foi possível salvar as credenciais. Confira os dados e as permissões.');
   setForm(f=>({...f,client_secret:'',webhook_signing_key:''}));await carregar(empresaId);setVersao(v=>v+1);setMsg('Credenciais salvas. Agora faça uma simulação de frete.');
  }catch(e){setMsg(e instanceof Error?e.message:'Não foi possível salvar.')}finally{setSalvando(false)}
 }
 async function desconectar(){
  if(!confirm('Desconectar o Uber Direct desta empresa? O histórico das entregas será preservado.'))return;
  setSalvando(true);
  try{const {error}=await supabase.rpc('desconectar_uber_direct',{p_empresa_id:empresaId});if(error)throw Error('Não foi possível desconectar.');setStatus(null);setForm(vazio);setVersao(v=>v+1);setMsg('Uber Direct desconectado.')}catch(e){setMsg(e instanceof Error?e.message:'Erro ao desconectar.')}finally{setSalvando(false)}
 }
 async function copiar(){try{await navigator.clipboard.writeText(webhookUrl);setMsg('Endereço do webhook copiado.')}catch{setMsg('Não foi possível copiar automaticamente. Selecione o endereço abaixo e copie.');}}
 return <main className="min-h-screen bg-neutral-50 p-4"><div className="mx-auto max-w-3xl">
  <Link href="/admin/integracoes" className="text-sm text-brand-700">← Integrações</Link>
  <div className="mt-3 flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-xl font-bold">Uber Direct</h1><p className="text-sm text-neutral-500">{empresaNome} · Entregas sob demanda</p></div><span className="rounded-full bg-neutral-200 px-3 py-1 text-xs font-bold text-neutral-700">{carregando?'Carregando...':status?'Credenciais cadastradas':'Não configurado'}</span></div>
  {msg&&<div role="status" className="mt-4 rounded-xl border bg-white p-3 text-sm">{msg}</div>}
  <section className="mt-5 rounded-2xl border bg-white p-5"><h2 className="font-bold">1. Acesse sua conta Uber Direct</h2><p className="mt-2 text-sm text-neutral-600">Entre ou crie sua conta no portal. Abra a seção de gerenciamento, depois Desenvolvedor (Developer), e copie o Customer ID, Client ID e Client Secret. Selecione o ambiente correspondente no formulário.</p><a href="https://direct.uber.com/" target="_blank" rel="noopener noreferrer" className="mt-4 inline-block rounded-lg border border-brand-700 px-4 py-2.5 text-sm font-bold text-brand-700">Abrir painel Uber Direct ↗</a><p className="mt-3 text-xs text-neutral-500">Para entregas reais, a conta precisa estar liberada pela Uber e ter faturamento configurado. Comece em Teste.</p></section>
  <section className="mt-5 rounded-2xl border bg-white p-5"><h2 className="font-bold">2. Configure as credenciais e notificações</h2><p className="mt-2 text-sm text-neutral-600">Na aba Webhooks do portal, cadastre o evento <b>event.delivery_status</b> com o endereço abaixo e copie a chave de assinatura fornecida pela Uber.</p>
   <label className="mt-3 block text-xs font-medium">URL do webhook<input readOnly value={webhookUrl} className={campo}/></label><button type="button" onClick={copiar} disabled={!webhookUrl} className="mt-2 rounded-lg border px-3 py-2 text-xs font-semibold">Copiar URL</button>
   <div className="mt-5 grid gap-4 md:grid-cols-2">
    <label className="text-sm font-medium">Customer ID<input value={form.customer_id} onChange={e=>setForm({...form,customer_id:e.target.value})} className={campo}/></label>
    <label className="text-sm font-medium">Client ID<input value={form.client_id} onChange={e=>setForm({...form,client_id:e.target.value})} className={campo}/></label>
    <label className="text-sm font-medium">Ambiente<select value={form.ambiente} onChange={e=>setForm({...form,ambiente:e.target.value})} className={campo}><option value="teste">Teste / Sandbox</option><option value="producao">Produção</option></select></label>
    <label className="text-sm font-medium">Client Secret<input type="password" autoComplete="new-password" value={form.client_secret} onChange={e=>setForm({...form,client_secret:e.target.value})} placeholder={status?.tem_secret?'Cadastrado — copie para atualizar':''} className={campo}/></label>
    <label className="text-sm font-medium md:col-span-2">Webhook Signing Key<input type="password" autoComplete="new-password" value={form.webhook_signing_key} onChange={e=>setForm({...form,webhook_signing_key:e.target.value})} placeholder={status?.tem_webhook_key?'Cadastrada — copie para atualizar':''} className={campo}/></label>
   </div>
   <p className="mt-3 text-xs text-neutral-500">Os segredos não são exibidos novamente. Atualize os quatro campos juntos para evitar misturar ambientes.</p>
   <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={salvar} disabled={salvando||carregando||!empresaId||!form.client_secret.trim()||!form.webhook_signing_key.trim()} className="rounded-lg bg-brand-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{salvando?'Salvando...':status?'Atualizar credenciais':'Salvar credenciais'}</button>{status&&<button type="button" disabled={salvando} onClick={desconectar} className="rounded-lg border border-red-200 px-5 py-3 text-sm font-semibold text-red-700">Desconectar</button>}</div>
  </section>
  <TesteEntrega key={versao} empresaId={empresaId} provedor="uber_direct" habilitado={Boolean(status)&&!carregando&&!salvando}/>
  <section className="mt-5 rounded-2xl border bg-white p-5"><h2 className="font-bold">4. Ative as entregas</h2><p className="mt-2 text-sm text-neutral-600">Confirme endereço e telefone da loja. Depois de simular o frete, faça um pedido em ambiente de teste para validar a coleta e o webhook. Só então ative a operação real.</p><Link href="/admin/integracoes" className="mt-4 inline-block rounded-lg border px-4 py-2.5 text-sm font-bold text-brand-700">Voltar às configurações de entrega</Link></section>
 </div></main>
}
