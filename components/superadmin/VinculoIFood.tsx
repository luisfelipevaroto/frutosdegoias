"use client";
import {useEffect,useState} from 'react';
import {supabase} from '@/lib/supabase';

export default function VinculoIFood({empresaId}:{empresaId:string}){
  const [merchantId,setMerchantId]=useState('');
  const [salvo,setSalvo]=useState('');
  const [ambiente,setAmbiente]=useState<string|null>(null);
  const [erro,setErro]=useState('');
  const [msg,setMsg]=useState('');
  const [carregando,setCarregando]=useState(true);
  const [disponivel,setDisponivel]=useState(false);
  async function request(method:string,body?:unknown){
    const {data:{session}}=await supabase.auth.getSession();
    if(!session)throw Error('Sessão expirada.');
    const r=await fetch('/api/superadmin/ifood?empresaId='+encodeURIComponent(empresaId),{method,headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    const d=await r.json();if(!r.ok)throw Error(d.error||'Vínculo indisponível.');return d;
  }
  useEffect(()=>{
    let ativo=true;
    request('GET').then(d=>{if(ativo){setMerchantId(d.merchantId);setSalvo(d.merchantId);setAmbiente(d.ambiente);setDisponivel(true)}}).catch(e=>{if(ativo)setErro(e.message)}).finally(()=>{if(ativo)setCarregando(false)});
    return()=>{ativo=false};
  },[empresaId]);
  async function salvar(remover=false){
    if(remover&&!confirm('Remover o vínculo iFood desta empresa?'))return;
    setCarregando(true);setErro('');setMsg('');
    try{
      await request(remover?'DELETE':'POST',remover?undefined:{empresaId,merchantId:merchantId.trim()});
      const id=remover?'':merchantId.trim().toLowerCase();setMerchantId(id);setSalvo(id);
      setMsg(remover?'Vínculo removido.':'Vínculo salvo. A loja ainda precisa autorizar o aplicativo no iFood.');
    }catch(e){setErro(e instanceof Error?e.message:'Não foi possível salvar.')}finally{setCarregando(false)}
  }
  return <section className="mt-5 rounded-xl border p-4">
    <h4 className="font-bold text-sm">iFood · aplicação centralizada</h4>
    <p className="mt-1 text-xs text-neutral-500">Confirme a titularidade da loja antes de vincular seu Merchant ID. O responsável autoriza o aplicativo no Portal do Parceiro. Não ativa entregas.</p>
    <p className="mt-3 text-xs font-semibold">{ambiente?'Aplicação configurada: '+(ambiente==='producao'?'Produção':'Teste'):'Aplicação central ainda não configurada'}</p>
    <label className="mt-3 block text-xs font-medium">Merchant ID da loja<input className="mt-1 w-full rounded-lg border p-2.5 text-sm" disabled={!disponivel||carregando} value={merchantId} onChange={e=>setMerchantId(e.target.value)} placeholder="ID da loja no iFood"/></label>
    <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={!disponivel||carregando||!merchantId.trim()||merchantId.trim()===salvo} onClick={()=>salvar()} className="rounded-lg bg-brand-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Salvar vínculo</button>{salvo&&<button type="button" disabled={carregando} onClick={()=>salvar(true)} className="rounded-lg border px-4 py-2 text-xs text-red-700">Remover vínculo</button>}</div>
    {erro&&<p role="alert" className="mt-2 text-xs text-red-700">{erro}</p>}{msg&&<p role="status" className="mt-2 text-xs text-green-700">{msg}</p>}
  </section>
}
