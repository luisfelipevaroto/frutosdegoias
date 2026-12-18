"use client";

import { buscarPedidosPainel } from "@/lib/pedidos-painel";
import ControleAlertaPedidos from "@/components/ControleAlertaPedidos";
import { useAlertaPedidos } from "@/lib/use-alerta-pedidos";
import { DetectorNovosPedidos } from "@/lib/alerta-pedidos";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { getEmpresaAdminAtual } from "@/lib/empresa-admin";
import { Empresa } from "@/lib/empresa";
import { rotuloPagamento } from "@/lib/pagamentos";
import EntregaPedido from "@/components/EntregaPedido";
import { rotuloEntrega, statusVisualPedido } from "@/lib/entregas";
import CupomPedido from "@/components/CupomPedido";
const COLUNAS = [
  ["recebido", "Novos pedidos", "🔔"],
  ["em_preparo", "Em preparo", ""],
  ["pronto", "Prontos / aguardando coleta", ""],
  ["saiu_para_entrega", "Saiu para entrega", "🛵"],
  ["entregue", "Entregues", "✓"],
] as const;
const brl = (v: any) =>
  Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const tipoEntrega = (p: any) =>
  p.tipo_entrega === "entrega" ? "ENTREGA" : "RETIRADA";
export default function PainelPedidos() {
  const router = useRouter();
  const som = useAlertaPedidos();
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [pedidos, setPedidos] = useState<any[]>([]),
    [entregas, setEntregas] = useState<any[]>([]),
    [detalhe, setDetalhe] = useState<any>(null),
    [itens, setItens] = useState<any[]>([]),
    [empresaId, setEmpresaId] = useState(""),
    [empresaNome, setEmpresaNome] = useState(""),
    [erro, setErro] = useState(""),
    [mostrarCancelados, setMostrarCancelados] = useState(false);
  const detector = useRef(new DetectorNovosPedidos()),
    consulta = useRef({ ocupado: false, refazer: false });
  async function resolverEmpresa() {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/admin/login");
      return null;
    }
    const empresa = await getEmpresaAdminAtual(user.id);
    if (!empresa) {
      setErro("Seu usuário não possui acesso administrativo a esta empresa.");
      return null;
    }
    setEmpresa(empresa);
    setEmpresaId(empresa.id);
    setEmpresaNome(empresa.nome);
    return empresa.id;
  }
  async function carregar(eid = empresaId) {
    if (consulta.current.ocupado) {
      consulta.current.refazer = true;
      return;
    }
    consulta.current.ocupado = true;
    try {
      let id = eid;
      if (!id) {
        const x = await resolverEmpresa();
        if (!x) return;
        id = x;
      }
      const { data, error } = await buscarPedidosPainel(id);
      if (error) setErro(error.message);
      else {
        const entregasResult = await supabase
          .from("entregas_integradas")
          .select(
            "id,pedido_id,provedor,status,tracking_url,valor_cotacao,erro,ambiente,dados,entrega_externa_id",
          )
          .eq("empresa_id", id)
          .in(
            "pedido_id",
            (data ?? []).map((p) => p.id),
          );
        if (entregasResult.error) setErro(entregasResult.error.message);
        setEntregas(entregasResult.data ?? []);
        const todos = data ?? [];
        const lista = todos.filter((p: any) =>
          p.provedor_pagamento ? p.status_pagamento === "pago" : true,
        );
        if (detector.current.atualizar(lista).length) som.avisar();
        setPedidos(
          lista.map((p) => ({ ...p, status_pedido: statusVisualPedido(p) })),
        );
      }
    } catch (e) {
      setErro(
        e instanceof Error
          ? e.message
          : "Não foi possível atualizar os pedidos.",
      );
    } finally {
      consulta.current.ocupado = false;
      if (consulta.current.refazer) {
        consulta.current.refazer = false;
        void carregar(eid);
      }
    }
  }
  useEffect(() => {
    let vivo = true,
      ch: any,
      timer: ReturnType<typeof setInterval> | undefined;
    let atualizar = () => {};
    resolverEmpresa()
      .then((id) => {
        if (!vivo || !id) return;
        void carregar(id);
        ch = supabase
          .channel("painel-pedidos-" + id)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "pedidos",
              filter: "empresa_id=eq." + id,
            },
            () => void carregar(id),
          )
          .subscribe();
        timer = setInterval(() => void carregar(id), 15000);
        atualizar = () => {
          if (document.visibilityState === "visible") void carregar(id);
        };
        window.addEventListener("focus", atualizar);
        document.addEventListener("visibilitychange", atualizar);
      })
      .catch(() => {
        if (vivo)
          setErro(
            "Não foi possível abrir o painel de pedidos. Atualize a página.",
          );
      });
    return () => {
      vivo = false;
      if (timer) clearInterval(timer);
      if (ch) supabase.removeChannel(ch);
      window.removeEventListener("focus", atualizar);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, []);
  async function abrir(p: any) {
    setDetalhe(p);
    setItens([]);
    const { data, error } = await supabase
      .from("itens_pedido")
      .select(
        "id,quantidade,preco_unitario,produtos(nome,categoria,categorias(nome)),variacoes(nome),adicionais_ids",
      )
      .eq("empresa_id", empresaId)
      .eq("pedido_id", p.id);
    if (error) {
      setErro(error.message);
      return;
    }
    const adIds = [
      ...new Set((data ?? []).flatMap((x: any) => x.adicionais_ids ?? [])),
    ];
    let ads: any[] = [];
    if (adIds.length) {
      const r = await supabase
        .from("adicionais")
        .select("id,nome,preco")
        .eq("empresa_id", empresaId)
        .in("id", adIds);
      ads = r.data ?? [];
    }
    setItens(
      (data ?? []).map((x: any) => ({
        ...x,
        produto_nome: x.produtos?.nome,
        categoria_nome: x.produtos?.categorias?.nome || x.produtos?.categoria,
        variacao_nome: x.variacoes?.nome,
        adicionais: ads.filter((a) => (x.adicionais_ids ?? []).includes(a.id)),
      })),
    );
  }
  async function mudar(p: any, status: string, motivo?: string) {
    setErro("");
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      setErro("Entre novamente no painel.");
      return;
    }
    try {
      const r = await fetch("/api/admin/pedidos/status", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + session.access_token,
        },
        body: JSON.stringify({ empresaId, pedidoId: p.id, status, motivo }),
      });
      const body = await r.json();
      if (!r.ok) throw Error(body.error);
      if (detalhe?.id === p.id)
        setDetalhe({ ...detalhe, status_pedido: status });
      await carregar(empresaId);
    } catch (e) {
      setErro(
        e instanceof Error ? e.message : "Não foi possível atualizar o pedido.",
      );
    }
  }
  async function cancelar(p: any) {
    const motivo = prompt(
      "Motivo do cancelamento do pedido #" + p.numero + ":",
    )?.trim();
    if (motivo) await mudar(p, "cancelado", motivo);
  }

  async function confirmarPagamentoManual(p: any) {
    if (!window.confirm("Confirma que recebeu o pagamento deste pedido? Confira o PIX ou dinheiro antes de continuar.")) return;
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      setErro("Entre novamente no painel.");
      return;
    }
    const resposta = await fetch("/api/admin/pedidos/confirmar-pagamento", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ empresaId, pedidoId: p.id }),
    });
    const resultado = await resposta.json();
    if (!resposta.ok) {
      setErro(resultado.error || "Não foi possível confirmar o recebimento.");
      return;
    }
    if (detalhe?.id === p.id) setDetalhe({ ...detalhe, status_pagamento: "pago" });
    await carregar(empresaId);
  }
  const hoje = useMemo(
      () =>
        pedidos.filter(
          (p) =>
            new Date(p.criado_em).toDateString() === new Date().toDateString(),
        ),
      [pedidos],
    ),
    fat = hoje
      .filter((p) => p.status_pedido !== "cancelado")
      .reduce((s, p) => s + Number(p.valor_total || 0), 0),
    cancelados = pedidos.filter((p) => p.status_pedido === "cancelado");
  return (
    <main className="min-h-screen bg-neutral-100">
      <header className="sticky top-0 z-30 border-b bg-white">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <Link href="/admin" className="text-xs text-brand-700">
              ← Admin
            </Link>
            <h1 className="text-xl font-bold">
              Pedidos {empresaNome && `· ${empresaNome}`}
            </h1>
          </div>
          <div className="flex gap-2">
            <Link
              href="/admin/pdv"
              className="rounded-lg bg-brand-700 px-3 py-2 text-xs font-bold text-white"
            >
              + Novo pedido / PDV
            </Link>
            <button
              onClick={() => setMostrarCancelados(!mostrarCancelados)}
              className="rounded-lg border px-3 py-2 text-xs"
            >
              Cancelados ({cancelados.length})
            </button>
            <ControleAlertaPedidos som={som} />
          </div>
        </div>
      </header>
      {erro && (
        <div className="mx-auto mt-3 max-w-[1500px] rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {erro}
        </div>
      )}
      <section className="mx-auto grid max-w-[1500px] gap-4 overflow-x-auto p-4 lg:grid-cols-5">
        {COLUNAS.map(([status, titulo, ico]) => (
          <div
            key={status}
            className="min-w-[280px] rounded-2xl bg-neutral-200/60 p-3"
          >
            <div className="mb-3 flex justify-between">
              <h2 className="font-bold">
                {ico} {titulo}
              </h2>
              <b>{pedidos.filter((p) => p.status_pedido === status).length}</b>
            </div>
            <div className="space-y-3">
              {pedidos
                .filter((p) => p.status_pedido === status)
                .map((p) => (
                  <CardPedido
                    key={p.id}
                    p={p}
                    abrir={abrir}
                    mudar={mudar}
                    status={status}
                    entrega={entregas.find((e) => e.pedido_id === p.id)}
                  />
                ))}
            </div>
          </div>
        ))}
      </section>
      {mostrarCancelados && (
        <section className="mx-auto max-w-[1500px] p-4">
          <h2 className="mb-3 font-bold text-red-700">Pedidos cancelados</h2>
          {cancelados.map((p) => (
            <div key={p.id} className="mb-2 rounded-xl border bg-white p-3">
              <b>
                #{p.numero} · {p.clientes?.nome}
              </b>
              <p className="text-sm">
                {tipoEntrega(p)} · {brl(p.valor_total)} ·{" "}
                {p.motivo_cancelamento || "Sem motivo informado"}
              </p>
              <p className="text-xs text-neutral-400">
                {p.cancelado_em
                  ? new Date(p.cancelado_em).toLocaleString("pt-BR")
                  : ""}
              </p>
            </div>
          ))}
        </section>
      )}
      {detalhe && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
          onClick={() => setDetalhe(null)}
        >
          <aside
            className="h-full w-full max-w-md overflow-y-auto bg-white p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between">
              <h2 className="text-2xl font-black">Pedido #{detalhe.numero}</h2>
              <button onClick={() => setDetalhe(null)}>×</button>
            </div>
            <div className="mt-3">
              <span
                className={`inline-flex rounded-full px-3 py-1 text-xs font-black ${detalhe.tipo_entrega === "entrega" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}
              >
                {detalhe.tipo_entrega === "entrega"
                  ? "🛵 ENTREGA"
                  : "🏪 RETIRADA"}
              </span>
            </div>
            <div className="mt-3 rounded-xl bg-neutral-50 p-3 text-sm">
              <b>{detalhe.clientes?.nome || "Consumidor não identificado"}</b>
              {detalhe.clientes && (
                <>
                  <p>
                    {detalhe.clientes?.whatsapp || detalhe.clientes?.telefone}
                  </p>
                </>
              )}
              <p className="mt-2 font-semibold">
                {detalhe.tipo_entrega === "entrega"
                  ? "Endereço de entrega"
                  : "Retirada na loja"}
              </p>
              {detalhe.tipo_entrega === "entrega" && (
                <p>
                  {detalhe.endereco_entrega ||
                    detalhe.clientes?.endereco ||
                    "Endereço não informado"}
                </p>
              )}
              {detalhe.origem_pedido === "pdv" && (
                <p className="mt-1 text-xs font-semibold text-brand-700">
                  Pedido criado no PDV
                </p>
              )}
            </div>
            {itens.map((i) => (
              <div key={i.id} className="border-b py-3 text-sm">
                <div className="flex justify-between">
                  <b>
                    {i.quantidade}x {i.produto_nome}
                  </b>
                  <span>{brl(Number(i.preco_unitario) * i.quantidade)}</span>
                </div>
                {i.variacao_nome && (
                  <p className="text-xs text-neutral-500">{i.variacao_nome}</p>
                )}
                {i.adicionais?.length > 0 && (
                  <p className="text-xs text-neutral-500">
                    + {i.adicionais.map((a: any) => a.nome).join(", ")}
                  </p>
                )}
              </div>
            ))}
            {detalhe.observacoes && (
              <div className="mt-4 rounded-xl bg-amber-50 p-3 text-sm">
                <b>Observações do pedido</b>
                <p className="mt-1 whitespace-pre-wrap">
                  {detalhe.observacoes}
                </p>
              </div>
            )}
            {detalhe.forma_pagamento === "dinheiro" && (
              <div className="mt-3 rounded-xl bg-neutral-50 p-3 text-sm">
                <b>Pagamento em dinheiro</b>
                <p>
                  {detalhe.precisa_troco && detalhe.troco_para
                    ? `Troco para ${brl(detalhe.troco_para)}`
                    : "Não precisa de troco"}
                </p>
              </div>
            )}
            <div className="mt-4 flex justify-between border-t pt-4 text-lg font-black">
              <span>Total</span>
              <span>{brl(detalhe.valor_total)}</span>
            </div>
            {!detalhe.provedor_pagamento && detalhe.status_pagamento === "pendente" && detalhe.status_pedido !== "cancelado" && (
              <button
                onClick={() => confirmarPagamentoManual(detalhe)}
                className="mt-3 w-full rounded-lg bg-emerald-700 py-3 text-sm font-bold text-white"
              >
                Confirmar recebimento de PIX / dinheiro
              </button>
            )}
            {!detalhe.provedor_pagamento && detalhe.status_pagamento === "pago" && (
              <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
                Recebimento confirmado manualmente
              </p>
            )}
            {!["entregue", "cancelado"].includes(detalhe.status_pedido) && (
              <button
                onClick={() => cancelar(detalhe)}
                className="mt-5 w-full rounded-lg border border-red-300 py-2 text-sm font-semibold text-red-700"
              >
                Cancelar pedido
              </button>
            )}
            <EntregaPedido
              key={detalhe.id}
              empresaId={empresaId}
              pedido={pedidos.find((p) => p.id === detalhe.id) ?? detalhe}
              entrega={entregas.find((e) => e.pedido_id === detalhe.id)}
              atualizado={() => carregar(empresaId)}
            />
            <div className="mt-5">
              <CupomPedido pedido={detalhe} itens={itens} empresa={empresa} />
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
function CardPedido({ p, abrir, mudar, status, entrega }: any) {
  return (
    <article className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="flex justify-between">
        <b className="text-lg">#{p.numero}</b>
        <b>{brl(p.valor_total)}</b>
      </div>
      <div className="mt-2">
        <span
          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-black ${p.tipo_entrega === "entrega" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-800"}`}
        >
          {p.tipo_entrega === "entrega" ? "🛵 ENTREGA" : "🏪 RETIRADA"}
        </span>
      </div>
      <p className="mt-2 font-semibold">
        {p.clientes?.nome || "Consumidor não identificado"}
      </p>
      {(p.provedor_entrega === "uber_direct" ||
        entrega?.provedor === "uber_direct") && (
        <p className="mt-2 rounded bg-blue-50 p-2 text-xs text-blue-800">
          Uber · {rotuloEntrega(entrega?.status) || "Aguardando pedido pronto"}
        </p>
      )}
      <p className="text-xs text-neutral-500">
        Pagamento: {rotuloPagamento(p)}
        {p.origem_pedido === "pdv" ? " · PDV" : ""}
      </p>
      {!p.provedor_pagamento && p.status_pagamento === "pendente" && (
        <p className="mt-1 text-xs font-bold text-amber-700">Aguardando conferência do recebimento</p>
      )}
      <button
        onClick={() => abrir(p)}
        className="mt-3 w-full rounded-lg border py-2 text-sm font-semibold"
      >
        Ver pedido
      </button>
      {status === "recebido" && (
        <button
          onClick={() => mudar(p, "em_preparo")}
          className="mt-2 w-full rounded-lg bg-brand-700 py-2 text-xs font-bold text-white"
        >
          Iniciar preparo
        </button>
      )}
      {status === "em_preparo" && (
        <button
          onClick={() => mudar(p, "pronto")}
          className="mt-2 w-full rounded-lg bg-brand-700 py-2 text-xs font-bold text-white"
        >
          Marcar como pronto
        </button>
      )}
      {status === "pronto" &&
        p.provedor_entrega !== "uber_direct" &&
        entrega?.provedor !== "uber_direct" && (
          <button
            onClick={() =>
              mudar(
                p,
                p.tipo_entrega === "retirada"
                  ? "entregue"
                  : "saiu_para_entrega",
              )
            }
            className="mt-2 w-full rounded-lg bg-brand-700 py-2 text-xs font-bold text-white"
          >
            {p.tipo_entrega === "retirada"
              ? "Confirmar retirada"
              : "Saiu para entrega"}
          </button>
        )}
      {status === "pronto" &&
        (p.provedor_entrega === "uber_direct" ||
          entrega?.provedor === "uber_direct") && (
          <button
            onClick={() => abrir(p)}
            className="mt-2 w-full rounded-lg bg-brand-700 py-2 text-xs font-bold text-white"
          >
            Gerenciar entrega Uber
          </button>
        )}
      {status === "saiu_para_entrega" &&
        p.provedor_entrega !== "uber_direct" &&
        entrega?.provedor !== "uber_direct" && (
          <button
            onClick={() => mudar(p, "entregue")}
            className="mt-2 w-full rounded-lg bg-green-700 py-2 text-xs font-bold text-white"
          >
            Concluir
          </button>
        )}
    </article>
  );
}
function Kpi({ t, v }: { t: string; v: any }) {
  return (
    <div className="rounded-xl bg-neutral-50 p-3">
      <p className="text-[11px] text-neutral-500">{t}</p>
      <b>{v}</b>
    </div>
  );
}
