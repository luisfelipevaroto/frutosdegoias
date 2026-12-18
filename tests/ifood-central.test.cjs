const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const src=fs.readFileSync(path.join(__dirname,'../lib/ifood-central.ts'),'utf8');
const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const id='550e8400-e29b-41d4-a716-446655440000';
function load(env,fetch){
 const exports={};vm.runInNewContext(code,{exports,require:(name)=>{assert.equal(name,'server-only');return{}},process:{env},fetch,URLSearchParams,AbortSignal,encodeURIComponent});
 return exports;
}
const base={IFOOD_CENTRAL_AMBIENTE:'teste',IFOOD_CENTRAL_CLIENT_ID:'fake',IFOOD_CENTRAL_CLIENT_SECRET:'not-real',VERCEL_ENV:'preview'};
test('produção não é aceita no preview',()=>assert.equal(load({...base,IFOOD_CENTRAL_AMBIENTE:'producao'},()=>{}).ambienteIFoodCentral(),null));
test('sem credenciais centrais não envia requisições',async()=>{let calls=0;const lib=load({},()=>{calls++});await assert.rejects(lib.verificarMerchantIFood(id),/ainda não configurada/);assert.equal(calls,0)});
test('verifica exclusivamente o merchant associado sem criar entrega',async()=>{
 const calls=[];const lib=load(base,async(url,options)=>{calls.push({url,options});return calls.length===1?{ok:true,json:async()=>({accessToken:'fake-token'})}:{ok:true,json:async()=>({id,name:'Loja teste'})}});
 const r=await lib.verificarMerchantIFood(id);assert.equal(r.nome,'Loja teste');assert.equal(calls.length,2);assert.match(calls[1].url,new RegExp('/merchants/'+id+'$'));assert.equal(calls[1].options.method,undefined);assert.equal(calls[0].options.body.get('grantType'),'client_credentials');
});
test('nega autorização se iFood retorna outra loja',async()=>{const lib=load(base,async(url)=>url.includes('/oauth/')?{ok:true,json:async()=>({accessToken:'fake'})}:{ok:true,json:async()=>({id:'outro'})});await assert.rejects(lib.verificarMerchantIFood(id),/loja diferente/)});
test('403 da loja vira instrução de autorização',async()=>{const lib=load(base,async(url)=>url.includes('/oauth/')?{ok:true,json:async()=>({accessToken:'fake'})}:{ok:false,status:403});await assert.rejects(lib.verificarMerchantIFood(id),/ainda não autorizou/)});
