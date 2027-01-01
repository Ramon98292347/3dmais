import type { CartItem, CustomerData, OrderPayload } from "../catalog/types";
import { cartTotal, variantLabel } from "../cart/cartLogic";
import { calculateShippingQuote, createMercadoPagoPreference, submitOrderToWebhook } from "./checkout.functions";

export { createMercadoPagoPreference } from "./checkout.functions";
export { calculateShippingQuote } from "./checkout.functions";

export type ShippingQuote = {
  id: string;
  name: string;
  price: number;
  deliveryTime: number | null;
};

export interface PostalAddress {
  address: string;
  city: string;
  state: string;
}

export async function lookupPostalCode(cep: string, signal?: AbortSignal): Promise<PostalAddress> {
  const digits = cep.replace(/\D/g, "");
  if (digits.length !== 8) throw new Error("invalid_cep");

  const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`, { signal });
  if (!response.ok) throw new Error("postal_lookup_failed");

  const data = (await response.json()) as {
    erro?: boolean;
    logradouro?: string;
    localidade?: string;
    uf?: string;
  };
  if (data.erro || !data.localidade || !data.uf) throw new Error("postal_code_not_found");

  return { address: data.logradouro ?? "", city: data.localidade, state: data.uf };
}

export function validateCustomer(customer: CustomerData): Record<string, string> {
  const errors: Record<string, string> = {};
  if (customer.name.trim().split(/\s+/).length < 2) errors["name"] = "Informe seu nome completo.";
  if (
    customer.whatsapp.replace(/\D/g, "").length < 10 ||
    customer.whatsapp.replace(/\D/g, "").length > 13
  )
    errors["whatsapp"] = "Informe um WhatsApp válido com DDD.";
  if (!customer.city.trim()) errors["city"] = "Informe sua cidade.";
  if (!/^[A-Z]{2}$/.test(customer.state)) errors["state"] = "Selecione seu estado.";
  if (customer.cep && customer.cep.replace(/\D/g, "").length !== 8)
    errors["cep"] = "Informe um CEP com 8 dígitos.";
  return errors;
}

export function composeOrderNotes(notes: string, plateName: string, dedication: string) {
  const details = [
    plateName.trim() ? `Nome para a placa: ${plateName.trim()}` : "",
    dedication.trim() ? `Dedicatória: ${dedication.trim()}` : "",
  ].filter(Boolean);
  return [...details, notes.trim() ? `Observação: ${notes.trim()}` : ""].filter(Boolean).join("\n").slice(0, 1000);
}
export function createOrderPayload(
  customer: CustomerData,
  items: CartItem[],
  notes: string,
  orderId: string = crypto.randomUUID(),
  shipping?: ShippingQuote | null,
): OrderPayload {
  const orderItems = items.map((item) => ({
    productId: item.product.id,
    ...(item.variantId ? { variantId: item.variantId } : {}),
    name: item.product.name,
    quantity: item.quantity,
    unitPrice: item.product.price,
    subtotal: item.quantity * item.product.price,
    selectedOptions: Object.fromEntries(
      Object.entries(item.selectedOptions).map(([optionId, value]) => [
        item.product.options.find((option) => option.id === optionId)?.label ?? optionId,
        value,
      ]).concat(item.variantId ? [["Variação", variantLabel(item) ?? ""]] : []),
    ),
  }));
  if (shipping && shipping.price > 0) {
    orderItems.push({
      productId: "__shipping__",
      name: `Frete - ${shipping.name}`,
      quantity: 1,
      unitPrice: shipping.price,
      subtotal: shipping.price,
      selectedOptions: shipping.deliveryTime ? { Prazo: `até ${shipping.deliveryTime} dias úteis` } : {},
    });
  }
  return {
    orderId,
    customer,
    items: orderItems,
    notes,
    subtotal: orderItems.reduce((total, item) => total + item.subtotal, 0),
    createdAt: new Date().toISOString(),
  };
}
export interface CheckoutSource {
  submitOrder: typeof submitOrderToWebhook;
}
export const checkoutService: CheckoutSource = { submitOrder: submitOrderToWebhook };
