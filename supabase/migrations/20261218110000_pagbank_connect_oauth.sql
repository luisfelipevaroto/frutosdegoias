begin;

-- Mantém o mesmo modelo de autorização administrativa do Mercado Pago,
-- mas registra o provedor correto para que o callback valide o state.
create or replace function public.criar_estado_oauth_pagbank(p_empresa_id uuid,p_state text)
returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if auth.uid() is null or not public.is_admin_empresa(p_empresa_id) then
    raise exception 'Sem acesso';
  end if;
  if p_state is null or p_state !~ '^[a-f0-9]{64}$' then
    raise exception 'State OAuth inválido';
  end if;
  delete from public.oauth_estados where expira_em < now() or usado_em is not null;
  insert into public.oauth_estados(empresa_id,provedor,state,criado_por)
  values(p_empresa_id,'pagbank',p_state,auth.uid());
end
$$;

revoke all on function public.criar_estado_oauth_pagbank(uuid,text) from public,anon;
grant execute on function public.criar_estado_oauth_pagbank(uuid,text) to authenticated;

notify pgrst,'reload schema';
commit;
