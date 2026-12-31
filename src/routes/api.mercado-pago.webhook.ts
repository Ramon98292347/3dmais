import { createFileRoute } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";

const orderNotificationUrl = "https://n8n-n8n.ynlng8.easypanel.host/webhook/3dmais";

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
          const reference = String(payment.external_reference ?? "");
          if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(reference)) {
            console.error("Mercado Pago: referência do pedido inválida", reference);
            return new Response(null, { status: 422 });
          }
          const {supabaseAdmin} = await import("@/integrations/supabase/client.server");
          const database=supabaseAdmin as unknown as SupabaseClient;
          const orderMethod=await database.from("catalog_orders").select("checkout_method").eq("order_id",reference).maybeSingle();
          if (orderMethod.error || !orderMethod.data) return new Response(null,{status:502});
          if (orderMethod.data.checkout_method === "pix" && payment.payment_method_id !== "pix") {
            return new Response(null,{status:422});
          }
          const { data: order, error: paymentError } = await database.rpc("record_catalog_payment", {
            p_order_id: reference,
            p_payment_id: String(payment.id),
            p_payment_status: String(payment.status ?? ""),
            p_payment_status_detail: String(payment.status_detail ?? ""),
            p_amount: Number(payment.transaction_amount),
            p_currency: String(payment.currency_id ?? ""),
          });
          if (paymentError || !order) {
            console.error("Mercado Pago: não foi possível registrar o pagamento", paymentError?.message);
            return new Response(null, { status: 502 });
          }
          console.info("Mercado Pago: pagamento notificado", {
            id: payment.id, status: payment.status, reference,
          });
          if (payment.status === "approved") {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 15_000);
            try {
              const notify = await fetch(orderNotificationUrl, {
                method: "POST",
                headers: { "content-type": "application/json", accept: "application/json" },
                body: JSON.stringify({
                  event: "order.paid",
                  payment: {
                    id: String(payment.id),
                    status: payment.status,
                    statusDetail: payment.status_detail,
                    amount: payment.transaction_amount,
                    currency: payment.currency_id,
                  },
                  order,
                }),
                signal: controller.signal,
              });
              if (!notify.ok) return new Response(null, { status: 502 });
            } finally {
              clearTimeout(timeout);
            }
          }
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
