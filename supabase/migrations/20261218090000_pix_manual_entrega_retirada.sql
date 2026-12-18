begin;

-- PIX manual é um método presencial (como dinheiro), não uma cobrança online.
-- A empresa confirma o recebimento na entrega ou na retirada.
alter table public.pedidos
  add column if not exists pagamento_confirmado_em timestamptz,
  add column if not exists pagamento_confirmado_por uuid references auth.users(id);

-- Preserva o corpo atual da RPC e altera somente a condição que limitava
-- PIX manual à retirada. A migração falha explicitamente se o código-base
-- implantado não corresponder ao esperado.
do $migration$
declare
  definicao text;
  trecho_antigo text := $old$and tipo='retirada' and coalesce((cfg->>'pix_manual')::boolean,false)$old$;
  trecho_novo text := $new$and coalesce((cfg->>'pix_manual')::boolean,false)$new$;
begin
  definicao := pg_catalog.pg_get_functiondef(
    'public.criar_pedido_com_pagamento(uuid,boolean,jsonb)'::regprocedure
  );

  if pg_catalog.strpos(definicao, trecho_antigo) = 0 then
    raise exception 'Regra antiga de PIX manual não encontrada na RPC criar_pedido_com_pagamento. Nenhuma alteração foi aplicada.';
  end if;

  definicao := pg_catalog.replace(definicao, trecho_antigo, trecho_novo);
  execute definicao;
end
$migration$;

comment on column public.pedidos.pagamento_confirmado_em is
  'Data/hora em que a empresa confirmou manualmente o recebimento presencial.';
comment on column public.pedidos.pagamento_confirmado_por is
  'Usuário administrativo que confirmou manualmente o recebimento presencial.';

notify pgrst, 'reload schema';
commit;
