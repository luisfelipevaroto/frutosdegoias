# iFood centralizado — preparação para homologação
- A aplicação SaaS deve ser centralizada. Solicitar módulos Merchant e Shipping (Sob Demanda), homologar primeiro e obter autorização de cada loja no Portal do Parceiro.
- Configurar somente no servidor IFOOD_CENTRAL_CLIENT_ID, IFOOD_CENTRAL_CLIENT_SECRET e IFOOD_CENTRAL_AMBIENTE (teste ou producao); usar credenciais correspondentes. Não inserir segredos em NEXT_PUBLIC ou no banco de cada lojista.
- Aplicar a migração 20261218_ifood_vinculos.sql em cada projeto antes de usar o vínculo. No superadmin, conferir a titularidade e vincular o Merchant ID à empresa. Um merchant não pode pertencer a duas empresas.
- Após autorização pelo parceiro, o lojista testa acesso à loja pelo botão de verificação. O teste não solicita entrega nem confirma disponibilidade de Shipping.
- Despacho, cancelamento, eventos, idempotência, validação de cotação, cobertura e homologação de pedidos externos são etapas seguintes; não ativar iFood no checkout antes disso.
- Referências: https://developer.ifood.com.br/en-US/docs/getting-started/first-steps/request-access ; https://developer.ifood.com.br/en-US/docs/food/guides/modules/shipping/intro ; https://developer.ifood.com.br/en-US/docs/food/guides/modules/authentication/centralized
