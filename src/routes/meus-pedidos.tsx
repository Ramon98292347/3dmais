import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Package, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCustomerOrders, type CustomerOrder } from "@/features/orders/customer.functions";
import { money } from "@/features/catalog/catalogService";

export const Route = createFileRoute("/meus-pedidos")({
  head: () => ({ meta: [{ title: "Meus pedidos | RF Tecnologia" }] }),
  component: CustomerOrdersPage,
});

const labels: Record<string, string> = { received: "Recebido", paid: "Pago", processing: "Em produção", ready: "Pronto", shipped: "Enviado", completed: "Concluído", cancelled: "Cancelado" };
function CustomerOrdersPage() {
  const [whatsapp, setWhatsapp] = useState("");
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { setOrders(await getCustomerOrders({ data: { whatsapp } })); }
    catch { setOrders([]); setError("Não foi possível consultar agora. Confira o WhatsApp e tente novamente."); }
    finally { setBusy(false); }
  }
  return <main className="container py-12"><section className="mx-auto max-w-3xl space-y-6">
    <header><span className="section-eyebrow">ÁREA DO CLIENTE</span><h1 className="mt-2 text-4xl font-semibold">Meus pedidos</h1><p className="mt-2 text-muted-foreground">Digite o mesmo WhatsApp usado na compra para ver seus pedidos e links de acompanhamento.</p></header>
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border bg-card p-5 sm:flex-row"><Input required minLength={10} placeholder="WhatsApp com DDD" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} /><Button disabled={busy}><Search size={16} /> {busy ? "Consultando…" : "Consultar pedidos"}</Button></form>
    {error && <p className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">{error}</p>}
    {!error && !busy && whatsapp && !orders.length && <div className="rounded-2xl border p-8 text-center text-muted-foreground"><Package className="mx-auto mb-3" />Nenhum pedido encontrado para este WhatsApp.</div>}
    <div className="space-y-4">{orders.map((order) => <article key={order.order_id} className="rounded-2xl border bg-card p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Pedido #{order.tracking_code}</h2><p className="text-sm text-muted-foreground">{new Date(order.created_at).toLocaleString("pt-BR")}</p></div><span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">{labels[order.status] ?? order.status}</span></div><div className="mt-4 space-y-1 text-sm">{order.items.map((item, index) => <p key={index}>{item.quantity ?? 1} × {item.name}</p>)}</div><div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4"><strong>{money(Number(order.subtotal))}</strong><div className="flex gap-2">{order.nfc_public_code && <a className="text-sm font-semibold text-amber-700" href={`/p/${order.nfc_public_code}`} target="_blank" rel="noreferrer">Abrir mídia NFC</a>}<Link className="text-sm font-semibold text-primary" to="/pedido/$codigo" params={{ codigo: order.tracking_code }}>Acompanhar pedido →</Link></div></div></article>)}</div>
  </section></main>;
}
