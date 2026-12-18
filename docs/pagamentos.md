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
- PagBank: PIX via API Order e webhook existentes; foi implementado o Connect/OAuth, com state de uso único, callback, armazenamento server-side e renovação do par de tokens. O checkout transparente de cartão foi implementado com chave pública, criptografia no navegador e captura automática pela API Order. A ativação depende de configurar as variáveis da plataforma, aplicar as migrations e homologar em Sandbox.
- Cartão transparente PagBank: a chave pública é consultada/criada no backend e os dados do cartão são criptografados no navegador pelo SDK oficial. O backend recebe somente o cartão criptografado, cria o pedido e solicita captura automática. A primeira versão opera em 1 parcela; parcelamento e juros precisam ser definidos antes de liberar opções adicionais. Dados de cartão não são armazenados no sistema.

## Migrações e testes

Aplicar as migrations `20261218090000_pix_manual_entrega_retirada.sql`, `20261218110000_pagbank_connect_oauth.sql` e `20261218120000_pagbank_cartao_transparente.sql` antes de publicar. Elas ampliam PIX manual, criam o state OAuth e liberam cartão PagBank na RPC de criação de pedidos.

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

A migration `20261218110000_pagbank_connect_oauth.sql` cria o RPC protegido que registra o state. A migration `20261218120000_pagbank_cartao_transparente.sql` atualiza a validação SQL para permitir cartão online com o PagBank conectado. O callback consome atomicamente o state válido antes de trocar o code; em caso de falha é necessário iniciar nova autorização. O token do vendedor é salvo no servidor como `credenciais.token`, com refresh token e expiração; nunca é enviado ao navegador. O Connect exige que a URL de retorno seja idêntica à cadastrada no PagBank.

**A renovação automática já está conectada às rotas de PIX e webhook: quando o access token está próximo do vencimento, o backend usa o refresh token e persiste o novo par de tokens. O PagBank invalida o refresh token anterior a cada renovação; por isso, manter sempre o novo token é obrigatório. O webhook valida a assinatura ECDSA/SHA-256 sobre o corpo bruto antes de interpretar o JSON, usando o identificador `x-product-id` para localizar a conta e conferindo o pedido diretamente na API PagBank. Ainda é necessário validar o fluxo completo em Sandbox, inclusive chamadas simultâneas próximas da expiração, antes de liberar em produção.


### Validação da branch (18/12/2026)

- 25 testes automatizados de pagamentos aprovados, com chamadas ao gateway simuladas e geração real da imagem QR Code local.
- As três migrations foram executadas em PostgreSQL local (PGlite), usando a definição atual da RPC e tabelas/serviços auxiliares simulados; aprovados PIX manual em entrega/retirada, cartão online PagBank pendente, autorização OAuth e permissões.
- O teste SQL completo `tests/pagamentos-db.sql` requer base isolada e loja-fixture explicitamente indicada por `SET test.empresa_id`. Não executar no banco das lojas reais.
- Ainda pendentes: credenciais Connect da plataforma, renovação concorrente do refresh token, teste real no Sandbox de autorização, chave pública, cartão/PIX e webhook. Nenhuma migration foi aplicada em produção e nenhuma cobrança real foi gerada.
