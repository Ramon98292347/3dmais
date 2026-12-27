import type { CartItem, Product } from "../catalog/types";
export const clampQuantity = (quantity: number) =>
  Math.max(1, Number.isFinite(quantity) ? Math.floor(quantity) : 1);
export const cartTotal = (items: CartItem[]) =>
  items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
export const variantLabel = (item: CartItem) => {
  const variant = item.product.variants?.find((entry) => entry.id === item.variantId);
  if (!variant) return undefined;
  return variant.color && variant.color !== variant.name
    ? `${variant.name} · ${variant.color}`
    : variant.name;
};
export function addCartItem(
  items: CartItem[],
  product: Product,
  quantity: number,
  selectedOptions: Record<string, string>,
  variantId?: string,
): CartItem[] {
  const variant = product.variants?.find((entry) => entry.id === variantId);
  if ((product.variants?.length || variantId) && !variant) return items;
  const key = JSON.stringify([
    product.id,
    Object.entries(selectedOptions).sort(([a], [b]) => a.localeCompare(b)),
    ...(variant ? [variant.id] : []),
  ]);
  const pricedProduct = variant ? { ...product, price: variant.price } : product;
  const existing = items.find((item) => item.key === key);
  return existing
    ? items.map((item) =>
        item.key === key ? { ...item, product: pricedProduct, quantity: item.quantity + clampQuantity(quantity) } : item,
      )
    : [...items, { key, product: pricedProduct, quantity: clampQuantity(quantity), selectedOptions, ...(variant ? { variantId: variant.id } : {}) }];
}
export function restoreCart(raw: string, products: Product[]): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.reduce((items: CartItem[], item: unknown) => {
      if (
        !item ||
        typeof item !== "object" ||
        !("product" in item) ||
        !("quantity" in item) ||
        !("selectedOptions" in item)
      )
        return items;
      const saved = item.product;
      if (!saved || typeof saved !== "object" || !("id" in saved)) return items;
      const product = products.find((p) => p.id === saved.id);
      if (
        !product ||
        typeof item.quantity !== "number" ||
        !item.selectedOptions ||
        typeof item.selectedOptions !== "object"
      )
        return items;
      const options = Object.fromEntries(
        Object.entries(item.selectedOptions).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
      const variantId = "variantId" in item && typeof item.variantId === "string"
        ? item.variantId
        : undefined;
      return addCartItem(items, product, item.quantity, options, variantId);
    }, []);
  } catch {
    return [];
  }
}
