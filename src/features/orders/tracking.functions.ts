import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const trackingCode = z.string().trim().min(6).max(32).transform((value) => value.toUpperCase());

export type PublicOrderTracking = {
  tracking_code: string;
  created_at: string;
  status: "received" | "paid" | "processing" | "ready" | "shipped" | "completed" | "cancelled";
  shipping_tracking_code?: string | null;
  customer_name: string;
  city: string;
  state: string;
  items: { name?: string; quantity?: number; subtotal?: number }[];
  subtotal: number | string;
  nfc_public_code?: string | null;
};

export const getPublicOrderTracking = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ codigo: trackingCode }).parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: rows, error } = await database.rpc("get_public_order_tracking", { p_tracking_code: data.codigo });
    if (error) throw new Error("Não foi possível consultar o pedido.");
    const row = Array.isArray(rows) ? rows[0] : rows;
    return (row as PublicOrderTracking | null) ?? null;
  });
