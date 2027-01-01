import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Circle, Clock3, Package, Sparkles, Truck } from "lucide-react";
import { getPublicOrderTracking, type PublicOrderTracking } from "@/features/orders/tracking.functions";
import { money } from "@/features/catalog/catalogService";
import "../tracking-colors.css";

export const Route = createFileRoute("/pedido/$codigo")({
  loader: ({ params }) => getPublicOrderTracking({ data: { codigo: params.codigo } }),
  head: () => ({ meta: [{ title: "Acompanhe seu pedido | RF Tecnologia" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: OrderTrackingPage,
});

const steps: { status: PublicOrderTracking["status"]; label: string; icon: typeof Package }[] = [
  { status: "received", label: "Pedido recebido", icon: Clock3 },
  { status: "paid", label: "Pago", icon: CheckCircle2 },
  { status: "processing", label: "Em produção", icon: Package },
  { status: "ready", label: "Pedido pronto", icon: CheckCircle2 },
  { status: "shipped", label: "Enviado", icon: Truck },
  { status: "completed", label: "Concluído", icon: Sparkles },
];
const orderIndex: Record<string, number> = { received: 0, paid: 1, processing: 2, ready: 3, shipped: 4, completed: 5 };

function OrderTrackingPage() {
  const initialOrder = Route.useLoaderData();
  const { codigo } = Route.useParams();
  const [order, setOrder] = useState(initialOrder);
  useEffect(() => {
    setOrder(initialOrder);
    const timer = window.setInterval(() => {
      void getPublicOrderTracking({ data: { codigo } }).then((updated) => setOrder(updated));
    }, 5000);
    return () => window.clearInterval(timer);
  }, [codigo, initialOrder]);
  if (!order) return <main className="tracking-page"><section className="tracking-card tracking-empty"><Package size={38} /><h1>Pedido não encontrado</h1><p>Confira se o link recebido está completo ou fale conosco pelo WhatsApp.</p><Link to="/catalogo">Voltar à loja</Link></section></main>;
  const currentIndex = order.status === "cancelled" ? -1 : orderIndex[order.status] ?? 0;
  return <main className="tracking-page"><section className="tracking-card"><div className="tracking-brand"><Sparkles size={17} /> RF Tecnologia</div><div className="tracking-heading"><div><span>ACOMPANHAMENTO DO PEDIDO</span><h1>Olá, {order.customer_name}!</h1><p>Veja abaixo em qual etapa está o seu pedido.</p></div><strong>#{order.tracking_code}</strong></div>{order.status === "cancelled" ? <div className="tracking-cancelled">Este pedido foi cancelado. Entre em contato conosco para mais informações.</div> : <div className="tracking-steps">{steps.map((step, index) => { const Icon = step.icon; const active = index <= currentIndex; return <div className={`tracking-step tracking-step-${step.status} ${active ? "active" : ""}`} key={step.status}><div className="tracking-step-icon"><Icon size={18} /></div><span>{step.label}</span></div>; })}</div>}<div className="tracking-summary"><div><h2>Resumo</h2><p>Pedido realizado em {new Date(order.created_at).toLocaleDateString("pt-BR")}</p><p>Entrega: {order.city} — {order.state}</p></div><strong>{money(Number(order.subtotal))}</strong></div>{order.shipping_tracking_code && <div className="tracking-shipping-code"><strong>Código de rastreio</strong><span>{order.shipping_tracking_code}</span></div>}{order.nfc_public_code && <a className="tracking-nfc-link" href={`/p/${order.nfc_public_code}`} target="_blank" rel="noreferrer"><Sparkles size={18} /><span><strong>Seu NFC personalizado está pronto</strong><small>Toque aqui para abrir a página do seu pedido.</small></span><span aria-hidden="true">→</span></a>}<div className="tracking-items"><h2>Itens do pedido</h2>{order.items.map((item, index) => <div key={`${item.name}-${index}`}><span>{item.quantity ?? 1} × {item.name}</span><strong>{money(Number(item.subtotal ?? 0))}</strong></div>)}</div><Link className="tracking-back" to="/catalogo">Continuar na loja</Link></section></main>;
}
