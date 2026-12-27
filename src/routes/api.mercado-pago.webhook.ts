import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/mercado-pago/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["MERCADO_PAGO_WEBHOOK_SECRET"]?.trim();
        const token = process.env["MERCADO_PAGO_ACCESS_TOKEN"]?.trim();
        const notificationType = new URL(request.url).searchParams.get("type") ??
          new URL(request.url).searchParams.get("topic");
        const notificationIds = new URL(request.url).searchParams.getAll("data.id");
        const notificationId = notificationIds[0];
        if (notificationType === "payment" || notificationType === "payments") {
          if (!secret || !token || notificationIds.length !== 1 || !notificationId ||
              !/^\d+$/.test(notificationId)) return new Response(null, { status: 400 });
          const { validOrderSignature } = await import("@/features/checkout/mercadoPagoVerification");
          if (!validOrderSignature(notificationId, request.headers.get("x-request-id") ?? "",
            request.headers.get("x-signature") ?? "", secret)) {
            return new Response(null, { status: 401 });
          }
          const result = await fetch(`https://api.mercadopago.com/v1/payments/${notificationId}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            signal: AbortSignal.timeout(8000),
          });
          if (!result.ok) return new Response(null, { status: 502 });
          const payment = await result.json();
          console.info("Mercado Pago: pagamento notificado", {
            id: payment.id, status: payment.status, reference: payment.external_reference,
          });
          return new Response(null, { status: 204 });
        }
        const expectedId = process.env["MERCADO_PAGO_TEST_ORDER_ID"]?.trim();
        if (!secret || !token || !expectedId || !/^ORDTST[A-Z0-9]+$/.test(expectedId)) {
          return new Response(null, { status: 503 });
        }
        const ids = new URL(request.url).searchParams.getAll("data.id");
        const id = ids[0];
        if (ids.length !== 1 || !id || !/^ORDTST[A-Z0-9]+$/i.test(id)) {
          return new Response(null, { status: 400 });
        }
        const { validOrderSignature, isAccreditedTestOrder } =
          await import("@/features/checkout/mercadoPagoVerification");
        if (!validOrderSignature(id, request.headers.get("x-request-id") ?? "",
          request.headers.get("x-signature") ?? "", secret)) {
          return new Response(null, { status: 401 });
        }
        if (id.toUpperCase() !== expectedId) return new Response(null, { status: 204 });

        try {
          const result = await fetch(`https://api.mercadopago.com/v1/orders/${expectedId}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            signal: AbortSignal.timeout(8000),
          });
          if (!result.ok) return new Response(null, { status: 502 });
          const order = await result.json();
          const expectedReference = process.env["MERCADO_PAGO_TEST_ORDER_REFERENCE"]?.trim();
          if (!expectedReference) return new Response(null, { status: 503 });
          const accredited = isAccreditedTestOrder(order, {
            id: expectedId, reference: expectedReference, cents: 7499,
          });
          console.info("Mercado Pago: notificação de teste validada", { accredited });
          // Diagnostic only: never mutate an order or notify fulfillment.
          return new Response(null, { status: 204 });
        } catch {
          return new Response(null, { status: 502 });
        }
      },
    },
  },
});
