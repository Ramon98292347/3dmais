import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isAccreditedTestOrder, validOrderSignature } from "../features/checkout/mercadoPagoVerification";

const expected = { id: "ORDTST123", reference: "criar3d-teste-123", cents: 7499 };
const approved = {
  id: expected.id, external_reference: expected.reference, currency: "BRL",
  total_amount: "74.99", total_paid_amount: "82.22", status: "processed",
  status_detail: "accredited", transactions: { payments: [
    { amount: "74.99", status: "processed", status_detail: "accredited" },
  ] },
};

describe("Mercado Pago Orders", () => {
  it("checks the order amount, not the buyer's total with installments", () => {
    expect(isAccreditedTestOrder(approved, expected)).toBe(true);
    expect(isAccreditedTestOrder(approved, { ...expected, cents: 8222 })).toBe(false);
    expect(isAccreditedTestOrder(approved, { ...expected, reference: "other" })).toBe(false);
    expect(isAccreditedTestOrder({ ...approved, status: "created" }, expected)).toBe(false);
  });

  it("authenticates the exact request and order", () => {
    const ts = "1766810000";
    const hash = createHmac("sha256", "test-only").update(`id:ordtst123;request-id:req-123;ts:${ts};`).digest("hex");
    const signature = `ts=${ts},v1=${hash}`;
    expect(validOrderSignature(expected.id, "req-123", signature, "test-only")).toBe(true);
    expect(validOrderSignature(expected.id, "other", signature, "test-only")).toBe(false);
    expect(validOrderSignature(expected.id, "req-123", signature + ",v1=" + hash, "test-only")).toBe(false);
  });
});
