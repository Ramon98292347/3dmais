import { describe, expect, it } from "vitest";
import { shippingAfterDiscount, shippingPackages, shippingPostalCode } from "../features/checkout/shippingRules";

describe("Regras de frete", () => {
  it("registra medidas e peso por pacote", () => {
    expect(shippingPackages.penHolder).toEqual({ width: 18, height: 12, length: 12, weight: 0.2 });
    expect(shippingPackages.lamp).toEqual({ width: 25, height: 25, length: 35, weight: 0.2 });
  });

  it("normaliza o CEP sem aceitar texto extra", () => {
    expect(shippingPostalCode("01001-000")).toBe("01001000");
    expect(shippingPostalCode("CEP 01001-000")).toBeNull();
  });

  it("aplica o desconto da opção mais barata apenas no mínimo configurado", () => {
    expect(shippingAfterDiscount(1500, 1500, 19999, 20000)).toBe(1500);
    expect(shippingAfterDiscount(1500, 1500, 20000, 20000)).toBe(0);
    expect(shippingAfterDiscount(2300, 1500, 20000, 20000)).toBe(800);
    expect(shippingAfterDiscount(1500, 1500, 20000, null)).toBe(1500);
  });
});
