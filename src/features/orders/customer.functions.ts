import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const phoneSchema = z.object({ whatsapp: z.string().trim().min(10).max(20) });
export type CustomerOrder = {
  tracking_code: string;
  order_id: string;
  created_at: string;
  status: string;
  shipping_tracking_code?: string | null;
  subtotal: number | string;
  items: { name?: string; quantity?: number; subtotal?: number }[];
  nfc_public_code?: string | null;
};

export const getCustomerOrders = createServerFn({ method: "POST" })
  .validator((input: unknown) => phoneSchema.parse(input))
  .handler(async ({ data }) => {
    const { data: rows, error } = await (supabase as any).rpc("get_customer_orders", { p_whatsapp: data.whatsapp });
    if (error) throw new Error("Não foi possível consultar os pedidos.");
    return (rows ?? []) as CustomerOrder[];
  });
