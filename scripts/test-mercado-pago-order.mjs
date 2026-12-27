// Executar na raiz do catálogo com Node 24:
// node --env-file=.env scripts/test-mercado-pago-order.mjs
// Cria somente uma order manual: não captura pagamento nem usa dados de cartão.
import { randomUUID } from "node:crypto";

const token = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();
const buyer = process.env.MERCADO_PAGO_TEST_BUYER_EMAIL?.trim() || "comprador@example.com";
if (!token || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(buyer)) {
  console.error("Preencha o token de teste e, se informado, use um e-mail válido para a simulação.");
  process.exitCode = 1;
} else {
  try {
    const response = await fetch("https://api.mercadopago.com/v1/orders", {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json",
        "x-idempotency-key": randomUUID(),
      },
      body: JSON.stringify({
        type: "online",
        processing_mode: "manual",
        external_reference: `criar3d-teste-${randomUUID()}`,
        total_amount: "74.99",
        payer: { email: buyer },
        items: [{ title: "Criar3D — pedido de teste (sem postagem)", unit_price: "74.99", quantity: 1 }],
      }),
    });
    if (!response.ok) throw new Error(`Orders API respondeu HTTP ${response.status}`);
    const order = await response.json();
    if (!/^ORDTST[A-Z0-9]+$/.test(order.id ?? "") || order.status !== "created" ||
        order.currency !== "BRL" || order.total_amount !== "74.99") {
      throw new Error("A resposta não confirmou uma order de teste em reais; não abra o checkout.");
    }
    const url = new URL(order.checkout_url);
    if (url.protocol !== "https:" || !["www.mercadopago.com.br", "mercadopago.com.br"].includes(url.host) ||
        url.username || url.password || !url.pathname.startsWith("/checkout/")) {
      throw new Error("URL de checkout inesperada.");
    }
    console.log("Order de teste criada. Ainda não há pagamento nem postagem.");
    console.log(url.href);
  } catch (error) {
    console.error(error instanceof Error && /^(Orders API|A resposta|URL de checkout)/.test(error.message)
      ? error.message : "Não foi possível concluir a chamada de teste.");
    process.exitCode = 1;
  }
}
