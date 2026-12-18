begin;

-- Libera cartão online também para PagBank. O provedor continua sendo
-- escolhido pelo status da empresa e a regra de exclusividade permanece no banco.
do $migration$
declare
  definicao text;
  trecho_antigo text := $old$(forma='cartao' and provedor='mercado_pago' and coalesce((cfg->>'cartao_online')::boolean,false))$old$;
  trecho_novo text := $new$(forma='cartao' and coalesce((cfg->>'cartao_online')::boolean,false))$new$;
begin
  definicao := pg_catalog.pg_get_functiondef(
    'public.criar_pedido_com_pagamento(uuid,boolean,jsonb)'::regprocedure
  );
  if pg_catalog.strpos(definicao, trecho_antigo) = 0 then
    raise exception 'Regra exclusiva de cartão Mercado Pago não encontrada na RPC. Nenhuma alteração foi aplicada.';
  end if;
  definicao := pg_catalog.replace(definicao, trecho_antigo, trecho_novo);
  execute definicao;
end
$migration$;

notify pgrst,'reload schema';
commit;
