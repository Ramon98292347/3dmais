// Medidas externas da embalagem individual; unidades da API: cm e kg.
export const shippingPackages = {
  penHolder: { width: 18, height: 12, length: 12, weight: 0.2 },
  lamp: { width: 25, height: 25, length: 35, weight: 0.2 },
} as const;

export function shippingPackageForProduct(name: string, category?: string) {
  const text = `${name} ${category ?? ""}`.toLocaleLowerCase("pt-BR");
  return text.includes("lumin") ? shippingPackages.lamp : shippingPackages.penHolder;
}

export type ShippingPackage = keyof typeof shippingPackages;

export function shippingPostalCode(value: string): string | null {
  const trimmed = value.trim();
  return /^\d{5}-?\d{3}$/.test(trimmed) ? trimmed.replace("-", "") : null;
}

// Calcula em centavos para não arredondar incorretamente no limite da promoção.
export function shippingAfterDiscount(
  selectedCents: number,
  cheapestCents: number,
  subtotalCents: number,
  freeThresholdCents: number | null,
): number {
  if (freeThresholdCents === null || subtotalCents < freeThresholdCents) return selectedCents;
  return Math.max(0, selectedCents - cheapestCents);
}
