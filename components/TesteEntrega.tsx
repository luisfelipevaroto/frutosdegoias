"use client";
import {useState} from 'react';
import {supabase} from '@/lib/supabase';

export default function TesteEntrega({empresaId, provedor, habilitado = true}: {empresaId:string; provedor:'uber_direct'|'ifood'; habilitado?:boolean}) {
  const [destino,setDestino]=useState('');
  const [ocupado,setOcupado]=useState(false);
  const [resultado,setResultado]=useState<{mensagem:string;valor?:number;ambiente?:string;nome?:string;ok:boolean}|null>(null);
  const uber=provedor==='uber_direct';
  async function testar(){
    setOcupado(true);setResultado(null);
    try{
      const {data:{session}}=await supabase.auth.getSession();
      if(!session)throw new Error('Entre novamente no painel.');
      const r=await fetch('/api/admin/integracoes/entrega/testar',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({empresaId,provedor,...(uber?{destino}:{})})});
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||'Teste indisponível.');
      setResultado({ok:true,mensagem:d.mensagem,valor:d.valor,ambiente:d.ambiente,nome:d.nome});
    }catch(e){setResultado({ok:false,mensagem:e instanceof Error?e.message:'Teste indisponível.'});}
    finally{setOcupado(false);}
  }
  return <section className="mt-5 rounded-2xl border bg-white p-5">
    <h2 className="font-bold">{uber?'3. Testar conexão e simular frete':'3. Verificar autorização'}</h2>
    <p className="mt-1 text-sm text-neutral-600">{uber?'Informe um endereço de destino para verificar a disponibilidade. A simulação não solicita entregador.':'Depois de autorizar nossa aplicação no Portal do Parceiro, confirme se o iFood liberou sua loja.'}</p>
    {uber&&<label className="mt-4 block text-sm font-medium">Endereço de destino<input className="mt-1 w-full rounded-lg border p-2.5" value={destino} onChange={e=>{setDestino(e.target.value);setResultado(null)}} placeholder="Rua, número, bairro, cidade, UF, CEP" maxLength={400}/></label>}
    <button type="button" disabled={!empresaId||!habilitado||ocupado||(uber&&destino.trim().length<12)} onClick={testar} className="mt-4 rounded-lg bg-brand-700 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{ocupado?'Verificando...':uber?'Simular frete':'Testar autorização'}</button>
    {resultado&&<div role="status" className={'mt-4 rounded-xl border p-3 text-sm '+(resultado.ok?'bg-green-50 text-green-800':'bg-amber-50 text-amber-900')}>
      <b>{resultado.ok?'Teste concluído':'Atenção'}</b><p className="mt-1">{resultado.mensagem}</p>
      {resultado.nome&&<p className="mt-1">Loja: {resultado.nome}</p>}
      {resultado.ambiente&&<p>Ambiente: {resultado.ambiente==='producao'?'Produção':'Teste'}</p>}
      {typeof resultado.valor==='number'&&<p className="mt-2 text-lg font-bold">{resultado.valor.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</p>}
    </div>}
  </section>
}
