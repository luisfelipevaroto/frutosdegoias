# Provedor e formas de pagamento

Cada empresa pode configurar Mercado Pago ou PagBank, apenas um gateway online ativo por vez. A exclusividade é aplicada no banco e no backend. Trocar ou desconectar um gateway não apaga o histórico de pedidos nem as referências de cobranças anteriores.

## Formas de pagamento

O painel controla quais métodos aparecem no checkout:

- **PIX online:** cobrança criada pelo gateway conectado, com QR Code/copia e cola e confirmação automática por webhook.
- **Cartão online:** pagamento transparente dentro do checkout, quando o gateway e sua integração estiverem habilitados.
- **PIX manual:** intenção de pagamento presencial, disponível para entrega ou retirada. Não cria cobrança, QR Code, código copia e cola ou transação no gateway. O pedido fica pendente até a equipe conferir o recebimento e confirmar no painel.
- **Dinheiro:** pagamento presencial, com opção de informar troco.
- **Cartão presencial:** pagamento na entrega ou no balcão, conforme configuração.

PIX manual e dinheiro são métodos presenciais e independem do gateway conectado. O backend valida a configuração da empresa no momento da criação do pedido; não confia apenas nas opções exibidas no navegador.

## Confirmação manual

O painel de pedidos apresenta a indicação de recebimento pendente para pedidos presenciais. Um operador autorizado pode confirmar o recebimento após conferir o pagamento. A operação registra o status, data/hora e usuário responsável nos campos `pagamento_confirmado_em` e `pagamento_confirmado_por`.

Pedidos com `provedor_pagamento` preenchido não podem ser confirmados por essa ação manual: pagamentos online dependem da confirmação autenticada do gateway.

## Estado das integrações

- Mercado Pago: OAuth existente, PIX online e Checkout Pro para cartão.
- PagBank: PIX via API Order e webhook existentes; foi adicionada a primeira etapa do Connect/OAuth (início, state de uso único, callback e armazenamento de access/refresh token). A ativação depende de configurar as variáveis da plataforma, aplicar a migration OAuth e homologar em Sandbox. A renovação automática do refresh token e o cartão transparente ainda precisam ser concluídos antes da liberação geral.
- Cartão transparente PagBank: requer chave pública e criptografia do cartão no navegador pelo SDK oficial, seguida de criação e pagamento do pedido no backend. Dados de cartão não podem ser armazenados no sistema.

## Migrações e testes

Aplicar a migração `20261218090000_pix_manual_entrega_retirada.sql` antes de publicar a versão correspondente. Ela amplia PIX manual para entrega e retirada e adiciona os campos de auditoria da confirmação manual.

Executar:

```bash
node --test tests/pagamentos.test.cjs tests/pagbank.test.cjs
```

A migração deve ser aplicada primeiro em ambiente de teste. Não considerar o Connect nem o cartão PagBank liberados em produção até concluir testes de sandbox e homologação do PagBank.

## PagBank Connect / OAuth

Configurar no ambiente do servidor (Vercel ou hospedagem):

- `PAGBANK_CLIENT_ID` e `PAGBANK_CLIENT_SECRET`: credenciais da aplicação Connect criada no PagBank.
- `PAGBANK_CONNECT_AUTH_TOKEN`: token de autenticação da aplicação/parceiro exigido no cabeçalho Bearer pelos endpoints OAuth de troca e renovação.
- `PAGBANK_REDIRECT_URI`: URL fixa cadastrada na aplicação PagBank, apontando para `/api/integracoes/pagbank/callback`.
- `PAGBANK_ENV`: `sandbox` ou `producao`.
- `PAGBANK_APP_URL`: URL base do painel para retorno após a autorização.

A migration `20261218110000_pagbank_connect_oauth.sql` cria o RPC protegido que registra o state. O callback valida provedor, state, validade e uso único antes de trocar o code. O token do vendedor é salvo no servidor como `credenciais.token`, com refresh token e expiração; nunca é enviado ao navegador. O Connect exige que a URL de retorno seja idêntica à cadastrada no PagBank.

**A renovação automática já está conectada às rotas de PIX e webhook: quando o access token está próximo do vencimento, o backend usa o refresh token e persiste o novo par de tokens. O PagBank invalida o refresh token anterior a cada renovação; por isso, manter sempre o novo token é obrigatório. Ainda é necessário validar o fluxo completo em Sandbox, inclusive chamadas simultâneas próximas da expiração, antes de liberar em produção.
