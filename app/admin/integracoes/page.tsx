"use client";
import ConfirmacaoMercadoPago from "@/components/ConfirmacaoMercadoPago";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FormasPagamento from "@/components/FormasPagamento";
import {
  normalizarPagamentos,
  provedorConfigurado,
  Pagamentos,
} from "@/lib/pagamentos";
import { supabase } from "@/lib/supabase";
import { getEmpresaAdminAtual } from "@/lib/empresa-admin";
const PROVEDORES = [
  ["pagamento", "paypal", "PayPal"],
  ["pagamento", "infinitepay", "InfinitePay"],
  ["pagamento", "stone", "Stone"],
] as const;
type ProvedorEntrega = "uber_direct" | "ifood" | "entrega_99" | null;
type Pag = Pagamentos;
type Ent = {
  retirada: boolean;
  propria: boolean;
  integrada: boolean;
  taxa: number;
  cep_inicio: string;
  cep_fim: string;
  frete_gratis_ativo: boolean;
  frete_gratis_minimo: number;
  uber_direct: boolean;
  ifood: boolean;
  entrega_99: boolean;
  provedor_integrado?: ProvedorEntrega;
};
const pag0: Pag = normalizarPagamentos({
    dinheiro: true,
    cartao_entrega: true,
  }),
  ent0: Ent = {
    retirada: true,
    propria: false,
    integrada: false,
    taxa: 0,
    cep_inicio: "",
    cep_fim: "",
    frete_gratis_ativo: false,
    frete_gratis_minimo: 0,
    uber_direct: false,
    ifood: false,
    entrega_99: false,
    provedor_integrado: null,
  };
export default function Integracoes() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState(""),
    [empresaNome, setEmpresaNome] = useState(""),
    [dados, setDados] = useState<any[]>([]),
    [pag, setPag] = useState<Pag>(pag0),
    [ent, setEnt] = useState<Ent>(ent0),
    [moduloWhatsapp, setModuloWhatsapp] = useState(false),
    [moduloTracking, setModuloTracking] = useState(false),
    [moduloFreteGratis, setModuloFreteGratis] = useState(false),
    [moduloEntrega, setModuloEntrega] = useState(false),
    [moduloEntregaPropria, setModuloEntregaPropria] = useState(false),
    [moduloPagamentoOnline, setModuloPagamentoOnline] = useState(false),
    [msg, setMsg] = useState(""),
    [credStatus, setCredStatus] = useState<any[]>([]),
    [whatsStatus, setWhatsStatus] = useState<any[]>([]),
    [uberStatus, setUberStatus] = useState<any[]>([]),
    [ifoodStatus, setIfoodStatus] = useState<any[]>([]),
    [tracking, setTracking] = useState<any>({}),
    [mpToken, setMpToken] = useState(""),
    [mpAmbiente, setMpAmbiente] = useState("teste"),
    [salvandoMp, setSalvandoMp] = useState(false),
    [pbToken, setPbToken] = useState(""),
    [pbAmbiente, setPbAmbiente] = useState("teste"),
    [salvandoPb, setSalvandoPb] = useState(false);
  async function carregar(eid = empresaId) {
    let id = eid;
    if (!id) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/admin/login");
        return;
      }
      const e = await getEmpresaAdminAtual(user.id);
      if (!e) {
        setMsg("Sem acesso.");
        return;
      }
      id = e.id;
      setEmpresaId(id);
      setEmpresaNome(e.nome);
    }
    const [i, p, e, cs, ws, us, ifs, tr, mi, mp, mo, mg, mw, mt] = await Promise.all([
      supabase.from("integracoes_empresa").select("*").eq("empresa_id", id),
      supabase
        .from("configuracoes_loja")
        .select("valor")
        .eq("empresa_id", id)
        .eq("chave", "pagamentos")
        .maybeSingle(),
      supabase
        .from("configuracoes_loja")
        .select("valor")
        .eq("empresa_id", id)
        .eq("chave", "entrega")
        .maybeSingle(),
      supabase.rpc("status_credencial_pagamento", { p_empresa_id: id }),
      supabase.rpc("status_credencial_whatsapp", { p_empresa_id: id }),
      supabase.rpc("status_credencial_uber_direct", { p_empresa_id: id }),
      supabase.rpc("status_credencial_ifood", { p_empresa_id: id }),
      supabase
        .from("configuracoes_loja")
        .select("valor")
        .eq("empresa_id", id)
        .eq("chave", "tracking")
        .maybeSingle(),
      supabase.rpc("modulo_empresa_ativo", {
        p_empresa_id: id,
        p_chave: "entrega_integrada",
      }),
      supabase.rpc("modulo_empresa_ativo", {
        p_empresa_id: id,
        p_chave: "entrega_propria",
      }),
      supabase.rpc("modulo_empresa_ativo", {
        p_empresa_id: id,
        p_chave: "pagamento_online",
      }),
      supabase.rpc("modulo_empresa_ativo", {
        p_empresa_id: id,
        p_chave: "frete_gratis",
      }),
      supabase.rpc("modulo_empresa_ativo", { p_empresa_id: id, p_chave: "whatsapp_api" }),
      supabase.rpc("modulo_empresa_ativo", { p_empresa_id: id, p_chave: "tracking" }),
    ]);
    setModuloWhatsapp(!mw.error && mw.data === true);
    setModuloTracking(!mt.error && mt.data === true);
    setModuloFreteGratis(!mg.error && mg.data === true);
    setModuloEntrega(!mi.error && mi.data === true);
    setModuloEntregaPropria(!mp.error && mp.data === true);
    setModuloPagamentoOnline(!mo.error && mo.data === true);
    if (
      mg.error ||
      i.error ||
      p.error ||
      e.error ||
      cs.error ||
      mi.error ||
      mp.error ||
      mo.error
    ) {
      setMsg(
        i.error?.message ||
          p.error?.message ||
          e.error?.message ||
          mi.error?.message ||
          mp.error?.message ||
          mo.error?.message ||
          cs.error?.message ||
          "Erro ao carregar.",
      );
      return;
    }
    setDados(i.data ?? []);
    setCredStatus(cs.data ?? []);
    setWhatsStatus(ws.data ?? []);
    setUberStatus(us.data ?? []);
    setIfoodStatus(ifs.data ?? []);
    setTracking(tr.data?.valor || {});
    setPag(normalizarPagamentos(p.data?.valor ?? pag0));
    const ev = { ...ent0, ...((e.data?.valor as any) || {}) } as Ent;
    if (!ev.provedor_integrado)
      ev.provedor_integrado = ev.uber_direct
        ? "uber_direct"
        : ev.ifood
          ? "ifood"
          : ev.entrega_99
            ? "entrega_99"
            : null;
    ev.uber_direct = ev.provedor_integrado === "uber_direct";
    ev.ifood = ev.provedor_integrado === "ifood";
    ev.entrega_99 = ev.provedor_integrado === "entrega_99";
    setEnt(ev);
  }
  useEffect(() => {
    const retorno = new URLSearchParams(window.location.search).get("pb");
    if (retorno === "conectado") setMsg("Conta PagBank conectada com sucesso.");
    if (retorno === "erro") setMsg("Não foi possível conectar a conta PagBank. Confira as credenciais da plataforma e tente novamente.");
    void carregar();
    const atualizar = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const empresa = user ? await getEmpresaAdminAtual(user.id) : null;
      if (!empresa) {
        setModuloWhatsapp(false);
        setModuloTracking(false);
        setModuloFreteGratis(false);
        setModuloEntrega(false);
        setModuloEntregaPropria(false);
        setModuloPagamentoOnline(false);
        return;
      }
      const chaves = ["whatsapp_api", "tracking", "frete_gratis", "entrega_integrada", "entrega_propria", "pagamento_online"];
      const respostas = await Promise.all(chaves.map(p_chave => supabase.rpc("modulo_empresa_ativo", { p_empresa_id: empresa.id, p_chave })));
      const ativo = (i: number) => !respostas[i].error && respostas[i].data === true;
      setModuloWhatsapp(ativo(0));
      setModuloTracking(ativo(1));
      setModuloFreteGratis(ativo(2));
      setModuloEntrega(ativo(3));
      setModuloEntregaPropria(ativo(4));
      setModuloPagamentoOnline(ativo(5));
    };
    const timer = setInterval(atualizar, 60000);
    window.addEventListener("focus", atualizar);
    return () => { clearInterval(timer); window.removeEventListener("focus", atualizar); };
  }, []);
  const pagamentoConectado = provedorConfigurado(credStatus);
  function item(tipo: string, provedor: string) {
    return dados.find((x) => x.tipo === tipo && x.provedor === provedor);
  }
  async function toggle(tipo: string, provedor: string) {
    const atual = item(tipo, provedor);
    const { error } = await supabase.from("integracoes_empresa").upsert(
      {
        empresa_id: empresaId,
        tipo,
        provedor,
        ativo: !atual?.ativo,
        configuracoes: atual?.configuracoes || {},
      },
      { onConflict: "empresa_id,tipo,provedor" },
    );
    if (error) setMsg(error.message);
    else carregar(empresaId);
  }
  function selecionarProvedor(provedor: ProvedorEntrega) {
    setEnt({
      ...ent,
      provedor_integrado: provedor,
      uber_direct: provedor === "uber_direct",
      ifood: provedor === "ifood",
      entrega_99: provedor === "entrega_99",
    });
  }
  async function salvarOperacao() {
    if (
      ent.propria &&
      (!/^\d{8}$/.test(ent.cep_inicio.replace(/\D/g, "")) ||
        !/^\d{8}$/.test(ent.cep_fim.replace(/\D/g, "")) ||
        ent.cep_inicio.replace(/\D/g, "") > ent.cep_fim.replace(/\D/g, ""))
    )
      return setMsg("Informe uma faixa válida de CEP inicial e final.");
    if (
      ent.frete_gratis_ativo &&
      (!Number.isFinite(ent.frete_gratis_minimo) || ent.frete_gratis_minimo < 0)
    )
      return setMsg("Informe um valor mínimo válido para frete grátis.");
    let entregaBase = moduloEntregaPropria
      ? {
          ...ent,
          frete_gratis_ativo: moduloFreteGratis && ent.frete_gratis_ativo,
        }
      : { ...ent, propria: false };
    if (moduloEntrega && entregaBase.integrada) {
      const p = entregaBase.provedor_integrado || null;
      entregaBase = {
        ...entregaBase,
        uber_direct: p === "uber_direct",
        ifood: p === "ifood",
        entrega_99: p === "entrega_99",
      };
    }
    const entrega = moduloEntrega
      ? entregaBase
      : {
          ...entregaBase,
          integrada: false,
          provedor_integrado: null,
          uber_direct: false,
          ifood: false,
          entrega_99: false,
        };
    entrega.frete_gratis_ativo = moduloFreteGratis && ent.frete_gratis_ativo;
    if (!entrega.integrada) {
      entrega.uber_direct = false;
      entrega.ifood = false;
      entrega.entrega_99 = false;
    }
    const pagamentos = normalizarPagamentos(
      moduloPagamentoOnline && pagamentoConectado
        ? pag
        : { ...pag, pix_online: false, cartao_online: false },
    );
    const [a, b] = await Promise.all([
      supabase.from("configuracoes_loja").upsert(
        {
          empresa_id: empresaId,
          chave: "pagamentos",
          valor: pagamentos,
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: "empresa_id,chave" },
      ),
      supabase.from("configuracoes_loja").upsert(
        {
          empresa_id: empresaId,
          chave: "entrega",
          valor: entrega,
          atualizado_em: new Date().toISOString(),
        },
        { onConflict: "empresa_id,chave" },
      ),
    ]);
    setMsg(a.error?.message || b.error?.message || "Configurações salvas.");
  }
  async function desconectarPagamento(provedor: string) {
    if (
      !confirm(
        "Desconectar " +
          (provedor === "mercado_pago" ? "Mercado Pago" : "PagBank") +
          " e desativar as formas de pagamento online?",
      )
    )
      return;
    const { error } = await supabase.rpc("desconectar_provedor_pagamento", {
      p_empresa_id: empresaId,
      p_provedor: provedor,
    });
    if (error) setMsg(error.message);
    else {
      setMsg("Provedor desconectado. Você pode configurar outro.");
      await carregar(empresaId);
    }
  }
  async function conectarMercadoPago() {
    if (pagamentoConectado === "pagbank")
      return setMsg("Desconecte o PagBank antes de configurar Mercado Pago.");
    if (!moduloPagamentoOnline)
      return setMsg("Pagamento online não está liberado para esta empresa.");
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return setMsg("Sessão administrativa expirada.");
    const r = await fetch("/api/integracoes/mercado-pago/conectar", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ empresaId }),
    });
    const d = await r.json();
    if (!r.ok) return setMsg(d.error || "Não foi possível iniciar a conexão.");
    window.location.href = d.url;
  }
  async function conectarPagBank() {
    if (pagamentoConectado === "mercado_pago")
      return setMsg("Desconecte Mercado Pago antes de conectar PagBank.");
    if (!moduloPagamentoOnline)
      return setMsg("Pagamento online não está liberado para esta empresa.");
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return setMsg("Sessão administrativa expirada.");
    setMsg("Abrindo autorização segura do PagBank...");
    const response = await fetch("/api/integracoes/pagbank/conectar", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ empresaId }),
    });
    const data = await response.json();
    if (!response.ok) return setMsg(data.error || "Não foi possível iniciar a conexão PagBank.");
    window.location.href = data.url;
  }
  async function salvarPagBank() {
    if (pagamentoConectado === "mercado_pago")
      return setMsg("Desconecte Mercado Pago antes de configurar PagBank.");
    if (!moduloPagamentoOnline) return setMsg("Pagamento online não liberado.");
    if (!pbToken.trim()) return setMsg("Informe o token PagBank.");
    setSalvandoPb(true);
    const { error } = await supabase.rpc("salvar_credencial_pagamento", {
      p_empresa_id: empresaId,
      p_provedor: "pagbank",
      p_ambiente: pbAmbiente,
      p_credenciais: { token: pbToken.trim() },
    });
    let activationError: any = null;
    if (!error) {
      const result = await supabase.from("integracoes_empresa").upsert(
        {
          empresa_id: empresaId,
          tipo: "pagamento",
          provedor: "pagbank",
          ativo: true,
          configuracoes: { modo: "orders_api" },
        },
        { onConflict: "empresa_id,tipo,provedor" },
      );
      activationError = result.error;
    }
    setSalvandoPb(false);
    if (error || activationError)
      setMsg(error?.message || activationError.message);
    else {
      setPbToken("");
      setMsg(
        "Credenciais PagBank salvas e provedor conectado. O checkout PagBank será liberado após validar cobranças e webhooks.",
      );
      await carregar(empresaId);
    }
  }
  async function salvarMercadoPago() {
    if (pagamentoConectado === "pagbank")
      return setMsg("Desconecte o PagBank antes de configurar Mercado Pago.");
    if (!moduloPagamentoOnline)
      return setMsg("Pagamento online não está liberado para esta empresa.");
    if (!mpToken.trim()) return setMsg("Informe o Access Token.");
    setSalvandoMp(true);
    const { error } = await supabase.rpc("salvar_credencial_pagamento", {
      p_empresa_id: empresaId,
      p_provedor: "mercado_pago",
      p_ambiente: mpAmbiente,
      p_credenciais: { access_token: mpToken.trim() },
    });
    let activationError: any = null;
    if (!error) {
      const result = await supabase.from("integracoes_empresa").upsert(
        {
          empresa_id: empresaId,
          tipo: "pagamento",
          provedor: "mercado_pago",
          ativo: true,
          configuracoes: { modo: "checkout_pro" },
        },
        { onConflict: "empresa_id,tipo,provedor" },
      );
      activationError = result.error;
    }
    setSalvandoMp(false);
    if (error || activationError)
      setMsg(error?.message || activationError.message);
    else {
      setMpToken("");
      carregar(empresaId);
    }
  }
  return (
    <main className="min-h-screen bg-neutral-50 p-4">
      <div className="mx-auto max-w-4xl">
        <Link href="/admin" className="text-sm text-brand-700">
          ← Voltar ao painel
        </Link>
        <h1 className="mt-2 text-xl font-bold">
          Operação e integrações · {empresaNome}
        </h1>
        {msg && (
          <div className="my-4 rounded bg-white p-3 text-sm shadow-sm">
            {msg}
          </div>
        )}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <FormasPagamento
            valor={pag}
            alterar={setPag}
            liberado={moduloPagamentoOnline}
            provedor={pagamentoConectado}
          />
          <section className="rounded-xl border bg-white p-4">
            <h2 className="font-bold">Entrega</h2>
            <Check
              t="Retirada na loja"
              v={ent.retirada}
              set={(v) => setEnt({ ...ent, retirada: v })}
            />
            {moduloEntregaPropria && (
              <>
                <Check
                  t="Entrega própria"
                  v={ent.propria}
                  set={(v) => setEnt({ ...ent, propria: v })}
                />
                {ent.propria && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Num
                      t="Taxa R$"
                      v={ent.taxa}
                      set={(v) => setEnt({ ...ent, taxa: v })}
                    />
                    <div />
                    <label className="text-xs">
                      CEP inicial
                      <input
                        inputMode="numeric"
                        maxLength={9}
                        value={ent.cep_inicio}
                        onChange={(e) =>
                          setEnt({ ...ent, cep_inicio: e.target.value })
                        }
                        placeholder="00000-000"
                        className="mt-1 w-full rounded border p-2"
                      />
                    </label>
                    <label className="text-xs">
                      CEP final
                      <input
                        inputMode="numeric"
                        maxLength={9}
                        value={ent.cep_fim}
                        onChange={(e) =>
                          setEnt({ ...ent, cep_fim: e.target.value })
                        }
                        placeholder="00000-000"
                        className="mt-1 w-full rounded border p-2"
                      />
                    </label>
                    <p className="col-span-2 text-xs text-neutral-500">
                      Somente endereços dentro desta faixa podem receber entrega
                      própria.
                    </p>
                  </div>
                )}
              </>
            )}
            {moduloEntrega && (
              <div className="mt-3 border-t pt-2">
                <Check
                  t="Entrega integrada"
                  v={ent.integrada}
                  set={(v) => setEnt({ ...ent, integrada: v })}
                />
                {ent.integrada && (
                  <div className="mt-3 rounded-xl bg-neutral-50 p-3">
                    <p className="mb-2 text-xs font-semibold text-neutral-700">
                      Provedor de entrega
                    </p>
                    <p className="mb-3 text-[11px] text-neutral-500">
                      Escolha apenas um provedor. As credenciais dos demais
                      permanecem salvas.
                    </p>
                    <div className="grid gap-2">
                      <Provider
                        t="Uber envio"
                        desc={
                          uberStatus.length
                            ? "Configurado e disponível"
                            : "Configure as credenciais antes de usar"
                        }
                        checked={ent.provedor_integrado === "uber_direct"}
                        disabled={!uberStatus.length}
                        onClick={() => selecionarProvedor("uber_direct")}
                      />
                      <Provider
                        t="iFood"
                        desc={
                          ifoodStatus.length
                            ? "Configurado e disponível"
                            : "Configure as credenciais antes de usar"
                        }
                        checked={ent.provedor_integrado === "ifood"}
                        disabled={!ifoodStatus.length}
                        onClick={() => selecionarProvedor("ifood")}
                      />
                      <Provider
                        t="99 Entrega"
                        desc="Integração ainda não disponível"
                        checked={ent.provedor_integrado === "entrega_99"}
                        disabled
                        onClick={() => {}}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
            {moduloFreteGratis && (
              <div className="mt-3 border-t pt-2">
                <Check
                  t="Frete grátis"
                  v={ent.frete_gratis_ativo}
                  set={(v) => setEnt({ ...ent, frete_gratis_ativo: v })}
                />
                {ent.frete_gratis_ativo && (
                  <div className="mt-3">
                    <Num
                      t="Valor mínimo do pedido R$"
                      v={ent.frete_gratis_minimo}
                      set={(v) => setEnt({ ...ent, frete_gratis_minimo: v })}
                    />
                    <p className="mt-2 text-xs text-neutral-500">
                      Valor dos produtos após descontos. Vale para entrega
                      própria e integrada. O custo do entregador continua sendo
                      da loja.
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
        <button
          onClick={salvarOperacao}
          className="mt-4 rounded-lg bg-brand-700 px-5 py-2 text-sm font-semibold text-white"
        >
          Salvar operação
        </button>
        {moduloPagamentoOnline && (
          <>
            <h2 className="mt-8 font-bold">Pagamentos online</h2>
            <p className="mt-2 text-sm text-neutral-500">
              Uma empresa pode configurar apenas um provedor. Para trocar,
              desconecte o atual primeiro.
            </p>
            <section className="mt-3 rounded-xl border bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <b>Mercado Pago</b>
                <span className="text-xs">
                  {pagamentoConectado === "mercado_pago"
                    ? "Configurado"
                    : pagamentoConectado === "pagbank"
                      ? "Bloqueado — PagBank configurado"
                      : "Não configurado"}
                </span>
              </div>
              <fieldset
                disabled={pagamentoConectado === "pagbank" || salvandoMp}
                className="disabled:opacity-50"
              >
                <button
                  onClick={conectarMercadoPago}
                  className="mt-4 w-full rounded-lg bg-brand-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
                  disabled={pagamentoConectado === "pagbank"}
                >
                  {pagamentoConectado === "mercado_pago"
                    ? "Atualizar conexão Mercado Pago"
                    : "Conectar minha conta Mercado Pago"}
                </button>
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-neutral-500">
                    Configuração manual / desenvolvimento
                  </summary>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <select
                      aria-label="Ambiente Mercado Pago"
                      value={mpAmbiente}
                      onChange={(e) => setMpAmbiente(e.target.value)}
                      className="rounded border p-2"
                    >
                      <option value="teste">Teste</option>
                      <option value="producao">Produção</option>
                    </select>
                    <input
                      aria-label="Access Token Mercado Pago"
                      type="password"
                      autoComplete="new-password"
                      value={mpToken}
                      onChange={(e) => setMpToken(e.target.value)}
                      className="min-w-0 flex-1 rounded border p-2"
                      placeholder="Access Token"
                    />
                    <button
                      onClick={salvarMercadoPago}
                      disabled={
                        salvandoMp ||
                        !mpToken.trim() ||
                        pagamentoConectado === "pagbank"
                      }
                      className="rounded bg-brand-700 px-3 py-2 text-white disabled:opacity-50"
                    >
                      {salvandoMp ? "Salvando..." : "Salvar"}
                    </button>
                  </div>
                </details>
              </fieldset>
              {pagamentoConectado === "mercado_pago" && (
                <button
                  onClick={() => desconectarPagamento("mercado_pago")}
                  className="mt-3 rounded-lg border px-4 py-2 text-sm text-red-700"
                >
                  Desconectar Mercado Pago
                </button>
              )}
            </section>
            <section className="mt-3 rounded-xl border bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <b>PagBank</b>
                <span className="text-xs">
                  {pagamentoConectado === "pagbank"
                    ? "Credenciais configuradas"
                    : pagamentoConectado === "mercado_pago"
                      ? "Bloqueado — Mercado Pago configurado"
                      : "Não configurado"}
                </span>
              </div>
              <p className="mt-2 text-xs text-neutral-500">
                Conecte a conta PagBank da empresa com autorização oficial. A conexão usa o ambiente configurado para a aplicação da plataforma.
              </p>
              <button
                type="button"
                onClick={conectarPagBank}
                disabled={pagamentoConectado === "mercado_pago"}
                className="mt-3 w-full rounded-lg bg-brand-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {pagamentoConectado === "pagbank" ? "Atualizar conexão PagBank" : "Conectar minha conta PagBank"}
              </button>
              <p className="mt-3 text-xs text-neutral-500">
                O ambiente usado pelo botão OAuth é definido por PAGBANK_ENV no servidor. O seletor abaixo vale somente para credenciais manuais legadas.
              </p>
              <p className="mt-2 text-xs text-neutral-500">
                Alternativamente, mantenha a configuração manual abaixo para tokens de API legados.
              </p>
              <fieldset
                disabled={pagamentoConectado === "mercado_pago" || salvandoPb}
                className="mt-3 grid gap-2 disabled:opacity-50 sm:grid-cols-[140px_1fr_auto]"
              >
                <select
                  aria-label="Ambiente PagBank"
                  value={pbAmbiente}
                  onChange={(e) => setPbAmbiente(e.target.value)}
                  className="rounded border p-2"
                >
                  <option value="teste">Sandbox</option>
                  <option value="producao">Produção</option>
                </select>
                <input
                  type="password"
                  autoComplete="new-password"
                  aria-label="Token PagBank"
                  placeholder="Token secreto PagBank"
                  value={pbToken}
                  onChange={(e) => setPbToken(e.target.value)}
                  className="min-w-0 rounded border p-2"
                />
                <button
                  type="button"
                  onClick={salvarPagBank}
                  disabled={
                    salvandoPb ||
                    !pbToken.trim() ||
                    pagamentoConectado === "mercado_pago"
                  }
                  className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {salvandoPb ? "Salvando..." : "Salvar credenciais"}
                </button>
              </fieldset>
              {pagamentoConectado === "pagbank" && (
                <button
                  onClick={() => desconectarPagamento("pagbank")}
                  className="mt-3 rounded-lg border px-4 py-2 text-sm text-red-700"
                >
                  Desconectar PagBank
                </button>
              )}
            </section>
          </>
        )}
        {moduloEntrega && (
          <>
            <h2 className="mt-8 font-bold">Entrega integrada</h2>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <section
                className={`rounded-xl border bg-white p-4 ${ent.provedor_integrado === "uber_direct" ? "ring-2 ring-brand-500" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <b>Uber envio</b>
                    <p className="text-xs text-neutral-500">
                      Cotação dinâmica, despacho e rastreamento do entregador.
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-bold ${uberStatus.length ? "bg-green-100 text-green-700" : "bg-neutral-100 text-neutral-500"}`}
                  >
                    {ent.provedor_integrado === "uber_direct"
                      ? "Em uso"
                      : uberStatus.length
                        ? "Configurado"
                        : "Aguardando credenciais"}
                  </span>
                </div>
                <Link
                  href="/admin/integracoes/uber-direct"
                  className="mt-4 block rounded-lg bg-brand-700 px-4 py-3 text-center text-sm font-bold text-white"
                >
                  {uberStatus.length
                    ? "Gerenciar Uber envio"
                    : "Configurar Uber envio"}
                </Link>
              </section>
              <section
                className={`rounded-xl border bg-white p-4 ${ent.provedor_integrado === "ifood" ? "ring-2 ring-brand-500" : ""}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <b>iFood</b>
                    <p className="text-xs text-neutral-500">
                      Cotação, solicitação e acompanhamento da entrega.
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-1 text-xs font-bold ${ifoodStatus.length ? "bg-green-100 text-green-700" : "bg-neutral-100 text-neutral-500"}`}
                  >
                    {ent.provedor_integrado === "ifood"
                      ? "Em uso"
                      : ifoodStatus.length
                        ? "Configurado"
                        : "Aguardando credenciais"}
                  </span>
                </div>
                <Link
                  href="/admin/integracoes/ifood"
                  className="mt-4 block rounded-lg bg-brand-700 px-4 py-3 text-center text-sm font-bold text-white"
                >
                  {ifoodStatus.length ? "Gerenciar iFood" : "Configurar iFood"}
                </Link>
              </section>
              <section className="rounded-xl border bg-white p-4">
                <div>
                  <b>99 Entrega</b>
                  <p className="text-xs text-neutral-500">
                    Estrutura preparada para conexão quando as credenciais
                    estiverem disponíveis.
                  </p>
                </div>
                <div className="mt-4 rounded-lg bg-neutral-100 px-4 py-3 text-center text-sm font-semibold text-neutral-500">
                  Aguardando integração
                </div>
              </section>
              <section className="rounded-xl border bg-white p-4">
                <div>
                  <b>Logs de integrações</b>
                  <p className="text-xs text-neutral-500">
                    Consulte erros técnicos e eventos dos provedores sem expor
                    detalhes ao cliente.
                  </p>
                </div>
                <Link
                  href="/admin/integracoes/logs"
                  className="mt-4 block rounded-lg border px-4 py-3 text-center text-sm font-bold text-brand-700"
                >
                  Ver logs
                </Link>
              </section>
            </div>
          </>
        )}
        {pagamentoConectado === "mercado_pago" && (
          <ConfirmacaoMercadoPago empresaId={empresaId} />
        )}
        {moduloTracking && <>
        <h2 className="mt-8 font-bold">Marketing e rastreamento</h2>
        <section className="mt-3 rounded-xl border bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <b>Meta Pixel + Google Tag Manager</b>
              <p className="text-xs text-neutral-500">
                Rastreamento isolado por empresa e preparação dos eventos de
                e-commerce.
              </p>
            </div>
            <span
              className={`rounded-full px-2 py-1 text-xs font-bold ${tracking.meta_pixel_ativo || tracking.gtm_ativo ? "bg-green-100 text-green-700" : "bg-neutral-100 text-neutral-500"}`}
            >
              {tracking.meta_pixel_ativo || tracking.gtm_ativo
                ? "Ativo"
                : "Não configurado"}
            </span>
          </div>
          <Link
            href="/admin/integracoes/rastreamento"
            className="mt-4 block rounded-lg bg-brand-700 px-4 py-3 text-center text-sm font-bold text-white"
          >
            Configurar rastreamento
          </Link>
        </section>
        </>}
        {moduloWhatsapp && <>
        <h2 className="mt-8 font-bold">Comunicação</h2>
        <section className="mt-3 rounded-xl border bg-white p-4">
          <div className="flex justify-between gap-3">
            <div>
              <b>WhatsApp Oficial (Meta)</b>
              <p className="text-xs text-neutral-500">
                Notificações automáticas dos pedidos.
              </p>
            </div>
            <span
              className={`rounded-full px-2 py-1 text-xs font-bold ${whatsStatus.length ? "bg-green-100 text-green-700" : "bg-neutral-100 text-neutral-500"}`}
            >
              {whatsStatus.length ? "Conectado" : "Não conectado"}
            </span>
          </div>
          <Link
            href="/admin/integracoes/whatsapp"
            className="mt-4 block rounded-lg bg-green-600 px-4 py-3 text-center text-sm font-bold text-white"
          >
            {whatsStatus.length
              ? "Gerenciar WhatsApp"
              : "Configurar WhatsApp Oficial"}
          </Link>
        </section>
        </>}
        {moduloPagamentoOnline && <>
        <h2 className="mt-8 font-bold">Outros provedores de pagamento</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {PROVEDORES.map(([tipo, provedor, nome]) => {
            const x = item(tipo, provedor);
            return (
              <div
                key={provedor}
                className="flex items-center justify-between rounded-xl border bg-white p-4"
              >
                <b>{nome}</b>
                <span className="rounded-full bg-neutral-100 px-3 py-1 text-xs text-neutral-500">
                  Em breve
                </span>
              </div>
            );
          })}
        </div>
        </>}
      </div>
    </main>
  );
}
function Check({
  t,
  v,
  set,
}: {
  t: string;
  v: boolean;
  set: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between border-b py-2 text-sm">
      <span>{t}</span>
      <input
        type="checkbox"
        checked={v}
        onChange={(e) => set(e.target.checked)}
      />
    </label>
  );
}
function Num({
  t,
  v,
  set,
}: {
  t: string;
  v: number;
  set: (v: number) => void;
}) {
  return (
    <label className="text-[11px] text-neutral-500">
      {t}
      <input
        type="number"
        min="0"
        step=".01"
        value={v}
        onChange={(e) => set(Number(e.target.value))}
        className="mt-1 w-full rounded border p-2 text-sm text-neutral-900"
      />
    </label>
  );
}
function Provider({
  t,
  desc,
  checked,
  disabled,
  onClick,
}: {
  t: string;
  desc: string;
  checked: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex items-center gap-3 rounded-lg border p-3 text-left disabled:cursor-not-allowed disabled:opacity-50 ${checked ? "border-brand-600 bg-brand-50" : "bg-white"}`}
    >
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${checked ? "border-brand-600" : ""}`}
      >
        {checked && <span className="h-2 w-2 rounded-full bg-brand-600" />}
      </span>
      <span>
        <b className="block text-sm">{t}</b>
        <span className="text-[11px] text-neutral-500">{desc}</span>
      </span>
    </button>
  );
}
