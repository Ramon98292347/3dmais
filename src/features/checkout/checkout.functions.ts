import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { getMelhorEnvioAccessToken, melhorEnvioBaseUrl, userAgent } from "./melhorEnvio.server";

const orderPayloadSchema = z.object({
  orderId: z.string().uuid(),
  customer: z.object({
    name: z.string().trim().min(1).max(150),
    whatsapp: z.string().trim().min(1).max(20),
    city: z.string().trim().min(1).max(150),
    state: z.string().regex(/^[A-Z]{2}$/),
    cep: z.string().max(10),
    address: z.string().max(150),
    number: z.string().max(150),
    complement: z.string().max(150),
  }),
  items: z.array(z.object({
    productId: z.string().min(1).max(100),
    variantId: z.string().uuid().optional(),
    name: z.string().trim().min(1).max(160),
    quantity: z.number().int().min(1).max(99),
    unitPrice: z.number().finite().min(0).max(10_000_000),
    subtotal: z.number().finite().min(0).max(10_000_000),
    selectedOptions: z.record(z.string().max(120), z.string().max(500)),
  })).min(1).max(25),
  notes: z.string().max(1000),
  subtotal: z.number().finite().min(0).max(100_000_000),
  createdAt: z.string().datetime(),
});

const database = supabase as unknown as SupabaseClient;

export const calculateShippingQuote = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({
    cep: z.string().regex(/^\d{8}$/),
    subtotal: z.number().finite().min(0),
    quantity: z.number().int().min(1).max(25),
    package: z.object({
      width: z.number().finite().positive().max(200),
      height: z.number().finite().positive().max(200),
      length: z.number().finite().positive().max(200),
      weight: z.number().finite().positive().max(30),
    }).optional(),
  }).parse(input))
  .handler(async ({ data }) => {
    const token = await getMelhorEnvioAccessToken();
    const from = process.env["SHIPPING_ORIGIN_POSTAL_CODE"]?.replace(/\D/g, "") || "29140830";
    if (!token) return { success: false as const, error: "shipping_not_configured" as const };
    const packageData = data.package ?? { width: 18, height: 12, length: 12, weight: 0.3 };
    const response = await fetch(`${melhorEnvioBaseUrl()}/api/v2/me/shipment/calculate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", "User-Agent": userAgent() },
      body: JSON.stringify({ from: { postal_code: from }, to: { postal_code: data.cep }, products: [{ id: "catalogo", ...packageData, insurance_value: Math.max(data.subtotal, 0), quantity: data.quantity }] }),
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 401 || response.status === 403) {
      console.error("Melhor Envio recusou o token de frete.", response.status, await response.text());
      return { success: false as const, error: "shipping_unauthorized" as const };
    }
    if (!response.ok) {
      console.error("Melhor Envio não calculou o frete.", response.status, await response.text());
      return { success: false as const, error: "shipping_unavailable" as const };
    }
    const rows = (await response.json()) as { id?: number; name?: string; price?: string | number; delivery_time?: number; error?: string }[];
    const options = rows.filter((row) => Number(row.price) >= 0).map((row) => ({ id: String(row.id ?? row.name ?? "shipping"), name: row.name ?? "Melhor Envio", price: Number(row.price), deliveryTime: row.delivery_time ?? null })).sort((a, b) => a.price - b.price).slice(0, 3);
    return options.length ? { success: true as const, options } : { success: false as const, error: "shipping_unavailable" as const };
  });

export const submitOrderToWebhook = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const parsed = orderPayloadSchema.safeParse(input);
    if (!parsed.success) {
      throw new Error("Confira os dados do pedido.");
    }
    const customer = parsed.data.customer;
    const phoneLength = customer.whatsapp.replace(/\D/g, "").length;
    if (customer.name.trim().split(/\s+/).length < 2 || phoneLength < 10 || phoneLength > 13) {
      throw new Error("Confira os dados do pedido.");
    }

    const calculatedSubtotal = parsed.data.items.reduce((total, item) => {
      const lineSubtotal = item.quantity * item.unitPrice;
      if (Math.abs(lineSubtotal - item.subtotal) > 0.01) {
        throw new Error("O resumo do pedido é inválido.");
      }
      return total + lineSubtotal;
    }, 0);
    if (Math.abs(calculatedSubtotal - parsed.data.subtotal) > 0.01) {
      throw new Error("O resumo do pedido é inválido.");
    }
    return parsed.data;
  })
  .handler(async ({ data }) => {
    const { error: recordError } = await database.rpc("record_catalog_order", { p_order: data });
    if (recordError) {
      console.error("Falha ao registrar o pedido no histórico.", recordError.code, recordError.message);
      return { success: false, error: "history_unavailable" as const };
    }

    const notificationUrl = process.env["ORDER_NOTIFICATION_WEBHOOK_URL"]?.trim();
    if (notificationUrl) {
      try {
        await fetch(notificationUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ event: "new_order", orderId: data.orderId, customer: data.customer, items: data.items, subtotal: data.subtotal }),
          signal: AbortSignal.timeout(8_000),
        });
      } catch (error) {
        console.error("Não foi possível enviar a notificação do pedido.", error);
      }
    }

    return { success: true, orderId: data.orderId };
  });

export const createMercadoPagoPreference = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const parsed = orderPayloadSchema.safeParse(input);
    if (!parsed.success) throw new Error("Confira os dados do pedido.");
    return parsed.data;
  })
  .handler(async ({ data }) => {
    const token = process.env["MERCADO_PAGO_ACCESS_TOKEN"]?.trim();
    const siteUrl = (process.env["PUBLIC_SITE_URL"]?.trim() || "https://3dmais.vercel.app").replace(/\/$/, "");
    if (!token) return { success: false as const, error: "payment_not_configured" as const };

    const response = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json",
        "x-idempotency-key": data.orderId,
      },
      body: JSON.stringify({
        external_reference: data.orderId,
        items: data.items.map((item) => ({
          id: item.productId,
          title: item.name,
          quantity: item.quantity,
          currency_id: "BRL",
          unit_price: item.unitPrice,
        })),
        payer: { name: data.customer.name },
        back_urls: {
          success: `${siteUrl}/catalogo?pagamento=sucesso`,
          pending: `${siteUrl}/catalogo?pagamento=pendente`,
          failure: `${siteUrl}/catalogo?pagamento=falhou`,
        },
        auto_return: "approved",
        notification_url: `${siteUrl}/api/mercado-pago/webhook`,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      console.error("Mercado Pago recusou a preferência.", response.status, await response.text());
      return { success: false as const, error: "payment_unavailable" as const };
    }
    const preference = (await response.json()) as { init_point?: string };
    if (!preference.init_point) return { success: false as const, error: "payment_unavailable" as const };
    return { success: true as const, initPoint: preference.init_point };
  });
