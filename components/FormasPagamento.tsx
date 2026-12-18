import { Pagamentos, normalizarPagamentos } from "@/lib/pagamentos";

export default function FormasPagamento({ valor, alterar, liberado, provedor }: {
  valor: Pagamentos; alterar: (p: Pagamentos) => void; liberado: boolean; provedor: string | null;
}) {
  const online = liberado && !!provedor;
  const campos = [
    ["dinheiro", "Dinheiro"],
    ["cartao_entrega", "Cartão na entrega"],
    ["cartao_retirada", "Cartão de crédito no balcão (somente retirada)"],
    ["pix_manual", "PIX manual na entrega ou retirada"],
    ["cartao_online", "Cartão de crédito (online)"],
    ["pix_online", "PIX (online)"],
  ] as const;
  return (
    <section className="rounded-xl border bg-white p-4">
      <h2 className="font-bold">Formas de pagamento</h2>
      {campos.filter(([campo]) => liberado || (campo !== "cartao_online" && campo !== "pix_online")).map(([campo, label]) => (
        <label key={campo} className="flex items-center justify-between gap-3 border-b py-2 text-sm">
          <span>{label}</span>
          <input type="checkbox" checked={valor[campo]} disabled={((campo === "cartao_online" || campo === "pix_online") && !online) || (campo === "cartao_online" && provedor === "pagbank")}
            onChange={(e) => alterar(normalizarPagamentos({ ...valor, [campo]: e.target.checked }))} />
        </label>
      ))}
      {liberado && !online && <p className="mt-3 text-xs text-neutral-500">Configure o provedor para liberar pagamentos online.</p>}
      {liberado && provedor === "pagbank" && <p className="mt-3 text-xs text-amber-800">PagBank disponível para PIX online. Cartão de crédito online ainda não está disponível para este provedor.</p>}
      <p className="mt-3 text-xs text-neutral-500">PIX manual é pago na entrega ou retirada. O pedido fica aguardando a conferência e confirmação manual da equipe; nenhuma cobrança é gerada pelo sistema.</p>
    </section>
  );
}
