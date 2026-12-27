# Implantação: pagamento e frete na Criar3D

Status: preparação. Pagamento online, cotação automática e promoções ainda não estão ativos.

## Diagnóstico do Checkout Pro com API de Pedidos

Se no painel foi escolhida a API de Pedidos, execute com o Access Token de teste no `.env`. O e-mail da simulação é opcional e não é preciso criar conta de comprador:

```sh
node --env-file=.env scripts/test-mercado-pago-order.mjs
```

Esse diagnóstico cria uma order manual sem cartão, não modifica o Supabase nem o n8n e só entrega um link se a API identificar a order como de teste. Se a aplicação foi criada com a API de Preferências, usar o fluxo de Preferências em vez desse comando.

Abra o link em janela anônima, sem entrar na conta do Mercado Pago, e siga o [guia de compra de teste com cartão](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/integration-test/test-purchase-with-card).

Resultado confirmado na API: order de teste processada e acreditada, pedido de R$ 74,99, pagamento simulado em 2 parcelas totalizando R$ 82,22.

Para testar a notificação real, publique a rota de diagnóstico `/api/mercado-pago/webhook` em um ambiente HTTPS de teste, configure o evento **Order** na aba **Teste** do Mercado Pago e coloque o segredo, token de teste, ID e referência da order nas variáveis privadas do servidor. A rota rejeita assinaturas inválidas e apenas registra se a confirmação confere; ela não cria pedido de produção nem avisa o n8n. Use o reenvio de uma notificação da order configurada para testar a conciliação completa.

## Antes de iniciar

- Criar uma aplicação exclusiva da loja em [Suas integrações](https://www.mercadopago.com.br/developers/panel/app), escolhendo Checkout Pro para site próprio. Em Teste → Credenciais, copiar o Access Token de teste para `MERCADO_PAGO_ACCESS_TOKEN` no `.env` local, conforme `.env.example`. Não usar prefixo `VITE_`, publicar no Git ou enviar a chave no chat.
- Confirmar com a franquia acesso à [API Jadlog](https://integracoes.jadlog.com.br/integracao-por-api/) de cotação. Se indisponível, testar Jadlog via Melhor Envio antes de escolher a integração.
- Confirmar peso com embalagem e obter cotações econômicas para ES, RJ, MG e SP nos dois perfis. Origem: 29140-830. Porta-canetas: 18 × 12 × 12 cm; luminária: 35 × 25 × 25 cm; peso informado: 200 g por peça. Manaus como referência, não tarifa fixa: R$ 30,93 e R$ 70,59, respectivamente.

## Implementação e validação

1. Consultar a cotação no servidor, conforme CEP, variações, quantidade e embalagem; invalidar a cotação se o carrinho ou o CEP mudar. Guardar o serviço e os valores no pedido.
2. Aplicar desconto apenas no frete econômico elegível dos quatro estados, com teto definido após comparar taxas e cotações. No Bombeiro, R$ 74,99 é uma proposta ainda não aplicada; a R$ 15 de custo e meta de R$ 50, sobram R$ 9,99 antes das taxas e demais custos. Descontar também qualquer taxa incidente sobre o frete cobrado.
3. Recalcular preços e total no servidor, guardar o pedido como aguardando pagamento e abrir o checkout hospedado. Manter o checkout atual e o webhook do n8n até a validação do fluxo novo.
4. Configurar [notificações de pagamento](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications) em uma URL HTTPS dedicada quando ela estiver implantada. Validar assinatura, confirmar o pagamento na API, conferir referência, moeda e valor e tratar notificações repetidas sem duplicar pedidos. Não liberar postagem pela página de retorno.
5. Testar aprovação, pendência, recusa e reenvio de notificações sem cobrança real. Ativar produção só depois de validar frete, pagamento e envio de pedidos. Manter a compra de etiquetas manual nesta primeira etapa.
