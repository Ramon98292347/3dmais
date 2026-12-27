import { createHmac, timingSafeEqual } from "node:crypto";

export function validOrderSignature(orderId: string, requestId: string, signature: string, secret: string) {
  const fields = signature.split(",").map((field) => field.trim().split("="));
  const timestamps = fields.filter(([key]) => key === "ts");
  const hashes = fields.filter(([key]) => key === "v1");
  const timestamp = timestamps[0]?.[1] ?? "";
  const hash = hashes[0]?.[1] ?? "";
  if (!requestId || timestamps.length !== 1 || hashes.length !== 1 ||
      !/^\d{10,13}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(hash)) return false;
  const manifest = `id:${orderId.toLowerCase()};request-id:${requestId};ts:${timestamp};`;
  const expected = createHmac("sha256", secret).update(manifest).digest();
  return timingSafeEqual(expected, Buffer.from(hash, "hex"));
}

export function isAccreditedTestOrder(order: {
  id?: string;
  external_reference?: string;
  currency?: string;
  status?: string;
  status_detail?: string;
  total_amount?: string;
  transactions?: { payments?: { amount?: string; status?: string; status_detail?: string }[] };
}, expected: { id: string; reference: string; cents: number }) {
  const amount = (expected.cents / 100).toFixed(2);
  const payments = order.transactions?.payments ?? [];
  return /^ORDTST[A-Z0-9]+$/.test(expected.id) && expected.cents > 0 &&
    order.id === expected.id && order.external_reference === expected.reference &&
    order.currency === "BRL" && order.total_amount === amount &&
    order.status === "processed" && order.status_detail === "accredited" &&
    payments.length === 1 && payments[0]?.amount === amount &&
    payments[0]?.status === "processed" && payments[0]?.status_detail === "accredited";
}
