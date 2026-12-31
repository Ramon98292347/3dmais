import type { CartItem, OrderPayload, Product } from "../catalog/types";

export type CheckoutMethod = "checkout_pro" | "pix";
export const PIX_BULK_UNIT_CENTS = 6500;
export const PIX_BULK_MINIMUM = 3;

// A flag set by the store admin, not the name, category, SKU or color,
// is required. For products with variants the selected variant alone qualifies.
export function pixBulkEligible(product: Product, variantId?: string): boolean {
  if (product.variants.length || variantId) {
    const variant = product.variants.find((v) => v.id === variantId);
    return variant?.pixBulkEligible === true && variant.price >= 65;
  }
  return product.pixBulkEligible === true && product.price >= 65;
}

export function cartQuote(items: CartItem[], method: CheckoutMethod) {
  const eligibleQuantity = items.reduce((n, item) =>
    n + (pixBulkEligible(item.product, item.variantId) ? item.quantity : 0), 0);
  const applies = method === "pix" && eligibleQuantity >= PIX_BULK_MINIMUM;
  let baseCents = 0;
  let totalCents = 0;
  const lines = items.map((item) => {
    const normalCents = Math.round(item.product.price * 100);
    const unitCents = applies && pixBulkEligible(item.product, item.variantId)
      ? PIX_BULK_UNIT_CENTS : normalCents;
    baseCents += normalCents * item.quantity;
    totalCents += unitCents * item.quantity;
    return { key: item.key, unitPrice: unitCents / 100, subtotal: unitCents * item.quantity / 100 };
  });
  return { eligibleQuantity, applies, lines, subtotal: totalCents / 100, discount: (baseCents - totalCents) / 100 };
}

export interface TrustedCatalogLine {
  productId: string;
  name: string;
  price: number;
  pixBulkEligible: boolean;
  variants: { id: string; name: string; color: string | null; price: number; pixBulkEligible: boolean; isActive: boolean }[];
}

// Rebuild commercial data strictly from the current catalog on the server.
// Caller-controlled display names, prices, totals and eligibility cannot change the result.
export function repriceOrder(order: OrderPayload, catalog: TrustedCatalogLine[], method: CheckoutMethod) {
  const resolved = order.items.map((item) => {
    const product = catalog.find((p) => p.productId === item.productId);
    if (!product || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) throw new Error("Produto indisponível.");
    const variant = item.variantId ? product.variants.find((v) => v.id === item.variantId && v.isActive) : undefined;
    if ((product.variants.length > 0 || item.variantId) && !variant) throw new Error("Selecione uma variação disponível.");
    const normal = Math.round((variant?.price ?? product.price) * 100);
    if (!Number.isSafeInteger(normal) || normal < 0) throw new Error("Preço inválido.");
    const eligible = (variant ? variant.pixBulkEligible : product.pixBulkEligible) === true && normal >= PIX_BULK_UNIT_CENTS;
    return { item, product, variant, normal, eligible };
  });
  const eligibleQuantity = resolved.reduce((sum, line) => sum + (line.eligible ? line.item.quantity : 0), 0);
  const bulk = method === "pix" && eligibleQuantity >= PIX_BULK_MINIMUM;
  let cents = 0;
  const items = resolved.map(({item, product, variant, normal, eligible}) => {
    const unitCents = bulk && eligible ? PIX_BULK_UNIT_CENTS : normal;
    const lineCents = unitCents * item.quantity;
    cents += lineCents;
    const selectedOptions = { ...item.selectedOptions };
    delete selectedOptions["Variação"];
    if (variant) selectedOptions["Variação"] = variant.color && variant.color !== variant.name
      ? `${variant.name} · ${variant.color}` : variant.name;
    return { productId: product.productId, name: product.name, quantity: item.quantity,
      ...(variant ? { variantId: variant.id } : {}), selectedOptions,
      unitPrice: unitCents / 100, subtotal: lineCents / 100 };
  });
  return { ...order, items, subtotal: cents / 100 };
}

export function quoteMatches(requested: OrderPayload, authoritative: OrderPayload): boolean {
  return Math.round(requested.subtotal * 100) === Math.round(authoritative.subtotal * 100)
    && requested.items.length === authoritative.items.length
    && requested.items.every((item, i) => {
      const actual = authoritative.items[i];
      return actual && Math.round(item.unitPrice * 100) === Math.round(actual.unitPrice * 100)
        && Math.round(item.subtotal * 100) === Math.round(actual.subtotal * 100);
    });
}
