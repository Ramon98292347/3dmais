import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { quoteMatches, repriceOrder, type TrustedCatalogLine } from "./pricing";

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
    productId: z.string().uuid(),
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
const requestSchema = z.object({
  order: orderPayloadSchema,
  method: z.enum(["checkout_pro", "pix"]),
  payer: z.object({
    email: z.string().trim().email().max(254),
    documentType: z.enum(["CPF", "CNPJ"]),
    document: z.string().regex(/^(?:\d{11}|\d{14})$/),
  }).optional(),
}).superRefine(({order, method, payer}, ctx) => {
  const n = order.customer.whatsapp.replace(/\D/g, "").length;
  if (order.customer.name.split(/\s+/).length < 2 || n < 10 || n > 13) {
    ctx.addIssue({code: "custom", message: "Confira os dados do comprador."});
  }
  if (method === "pix" && (!payer || payer.document.length !== (payer.documentType === "CPF" ? 11 : 14))) {
    ctx.addIssue({code: "custom", message: "Informe e-mail e documento para o Pix."});
  }
});

async function loadTrustedCatalog(database: SupabaseClient, ids: string[]): Promise<TrustedCatalogLine[]> {
  const {data: rows,error} = await database.from("products")
    .select("id,name,price,pix_bulk_eligible,category_id")
    .in("id", ids).eq("is_active", true);
  if (error || !rows || rows.length !== ids.length) throw new Error("Produto indisponível.");
  const categories = await database.from("categories").select("id").in("id", [...new Set(rows.map(p => p.category_id))]).eq("is_active", true);
  if (categories.error) throw new Error("Catálogo indisponível.");
  const variants = await database.from("product_variants").select("id,product_id,name,color,price,pix_bulk_eligible,is_active").in("product_id", ids);
  if (variants.error) throw new Error("Variações indisponíveis.");
  const validCategories = new Set((categories.data ?? []).map(c => c.id));
  return rows.filter(r => validCategories.has(r.category_id)).map(r => ({
    productId: r.id, name: r.name, price: Number(r.price), pixBulkEligible: r.pix_bulk_eligible === true,
    variants: (variants.data ?? []).filter(v => v.product_id === r.id).map(v => ({
      id: v.id, name: v.name, color: v.color, price: Number(v.price),
      pixBulkEligible: v.pix_bulk_eligible === true, isActive: v.is_active === true,
    })),
  }));
}

export const createMercadoPagoPreference = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const parsed = requestSchema.safeParse(input);
    if (!parsed.success) throw new Error("Confira os dados do pedido.");
    return parsed.data;
  })
  .handler(async ({ data }) => {
    const token = process.env["MERCADO_PAGO_ACCESS_TOKEN"]?.trim();
    const siteUrl = (process.env["PUBLIC_SITE_URL"]?.trim() || "https://3dmais.vercel.app").replace(/\/$/, "");
    if (!token) return { success: false as const, error: "payment_not_configured" as const };
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const database=supabaseAdmin as unknown as SupabaseClient;
    let order;
    try {
      order = repriceOrder(data.order, await loadTrustedCatalog(database, [...new Set(data.order.items.map(i=>i.productId))]), data.method);
      if (!quoteMatches(data.order, order)) return { success: false as const, error: "price_changed" as const };
    } catch {
      return { success: false as const, error: "price_changed" as const };
    }

    // Save the authoritative amount before any payment can be issued.
    const {error: recordError} = await database.rpc("record_priced_catalog_order", {p_order: order, p_method: data.method});
    if (recordError) {
      console.error("Falha ao registrar o pedido.", recordError.code);
      return {success: false as const, error: "history_unavailable" as const};
    }

    const headers = { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json", "x-idempotency-key": order.orderId };
    if (data.method === "pix" && data.payer) {
      // Checkout Pro cannot exclude account_money. Dedicated Pix creation is
      // necessary to ensure the promotional amount is never available by card.
      const response = await fetch("https://api.mercadopago.com/v1/payments", {
        method: "POST", headers, signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          external_reference: order.orderId,
          description: `Pedido Criar3D.01 ${order.orderId.slice(0, 8).toUpperCase()}`,
          transaction_amount: order.subtotal,
          payment_method_id: "pix",
          payer: {email: data.payer.email, identification: {type: data.payer.documentType, number: data.payer.document}},
          notification_url: `${siteUrl}/api/mercado-pago/webhook`,
        }),
      });
      if (!response.ok) {
        console.error("Mercado Pago recusou a emissão Pix.", response.status);
        return {success: false as const, error: "payment_unavailable" as const};
      }
      const payment = await response.json() as {payment_method_id?: string; external_reference?: string; transaction_amount?: number; point_of_interaction?: {transaction_data?: {ticket_url?: string; qr_code?: string; qr_code_base64?: string}}};
      const tx = payment.point_of_interaction?.transaction_data;
      if (payment.payment_method_id !== "pix" || payment.external_reference !== order.orderId || Math.round(Number(payment.transaction_amount) * 100) !== Math.round(order.subtotal * 100) || !tx?.ticket_url) {
        return {success: false as const, error: "payment_unavailable" as const};
      }
      let link: URL;
      try {link = new URL(tx.ticket_url);} catch {return {success: false as const,error:"payment_unavailable" as const};}
      if (link.protocol !== "https:" || !["mercadopago.com.br","www.mercadopago.com.br"].includes(link.hostname)) return {success: false as const, error: "payment_unavailable" as const};
      // The provider-hosted ticket displays the actual QR / Pix copia e cola.
      return {success: true as const, initPoint: link.href};
    }

    const response = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST", headers, signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        external_reference: order.orderId,
        items: order.items.map(item=>({id:item.productId,title:item.name,quantity:item.quantity,currency_id:"BRL",unit_price:item.unitPrice})),
        payer: {name: order.customer.name},
        back_urls: {success: `${siteUrl}/catalogo?pagamento=sucesso`,pending: `${siteUrl}/catalogo?pagamento=pendente`,failure: `${siteUrl}/catalogo?pagamento=falhou`},
        auto_return:"approved",notification_url:`${siteUrl}/api/mercado-pago/webhook`,
      }),
    });
    if (!response.ok) {
      console.error("Mercado Pago recusou a preferência.", response.status);
      return {success: false as const, error: "payment_unavailable" as const};
    }
    const preference = await response.json() as {init_point?: string};
    if (!preference.init_point) return { success: false as const, error: "payment_unavailable" as const };
    return { success: true as const, initPoint: preference.init_point };
  });
