import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { AlertTriangle, ArrowLeft, Box, Boxes, Clipboard, ClipboardList, Download, ImagePlus, Link2, LogOut, Plus, QrCode, Save, Search, ShieldCheck, ShoppingCart, Sparkles, Trash2, TrendingUp } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { pageHead } from "@/features/catalog/config";
import { money } from "@/features/catalog/catalogService";
import { createAdminProductImageUpload } from "@/features/admin/admin.functions";

export const Route = createFileRoute("/admin")({
  head: () => pageHead("Administração | Criar3D.01", "Gerencie produtos e categorias."),
  component: AdminPage,
});

const database = supabase as unknown as SupabaseClient;
type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
};
type ProductRow = {
  id: string;
  category_id: string;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  price: number | string;
  cost_price: number | string;
  compare_at_price: number | string | null;
  is_active: boolean;
  track_stock: boolean;
  stock_quantity: number;
  low_stock_threshold: number;
  is_featured: boolean;
  badge: string | null;
  material: string | null;
  dimensions: string | null;
  production_time: string | null;
  features: string[];
  notes: string | null;
  keywords: string[];
  created_at: string;
};
type OrderRow = {
  order_id: string;
  created_at: string;
  status: "received" | "paid" | "processing" | "ready" | "shipped" | "completed" | "cancelled";
  tracking_code?: string | null;
  shipping_tracking_code?: string | null;
  nfc_public_code?: string | null;
  payment_status?: "pending" | "approved" | "rejected";
  mercado_pago_payment_id?: string | null;
  payment_status_detail?: string | null;
  customer: {
    name: string;
    whatsapp: string;
    city: string;
    state: string;
    cep: string;
    address: string;
    number: string;
    complement: string;
  };
  items: {
    productId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    selectedOptions: Record<string, string>;
  }[];
  notes: string;
  subtotal: number | string;
};

const orderStatusLabels: Record<OrderRow["status"], string> = {
  received: "Pedido recebido",
  paid: "Pago",
  processing: "Em produção",
  ready: "Pedido pronto",
  shipped: "Pedido enviado",
  completed: "Pedido concluído",
  cancelled: "Pedido cancelado",
};

const orderStatusClasses: Record<OrderRow["status"], string> = {
  received: "bg-slate-100 text-slate-700",
  paid: "bg-amber-100 text-amber-700",
  processing: "bg-blue-100 text-blue-700",
  ready: "bg-emerald-100 text-emerald-700",
  shipped: "bg-violet-100 text-violet-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-red-100 text-red-700",
};
type InventoryMovementRow = {
  id: string;
  product_id: string;
  product_name: string;
  order_id: string | null;
  quantity_change: number;
  reason: "manual_adjustment" | "order_started" | "order_cancelled";
  created_at: string;
};
type InventorySummaryRow = {
  product_id: string;
  product_name: string;
  stock_quantity: number;
  low_stock_threshold: number;
  net_units_out: number;
};
type AuditRow = { id: number; created_at: string; action: string; entity_type: string; entity_id: string | null; details: Record<string, unknown> };
type OptionDraft = {
  key: string;
  label: string;
  type: "text" | "select" | "textarea";
  values: string;
  required: boolean;
};
type VariantDraft = {
  name: string;
  color: string;
  price: string;
  compareAtPrice: string;
  shopeeId: string;
  shopeeUrl: string;
  stockQuantity: string;
};
type ProductDraft = {
  categoryId: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  price: string;
  costPrice: string;
  compareAtPrice: string;
  promotionActive: boolean;
  badge: string;
  material: string;
  dimensions: string;
  productionTime: string;
  features: string;
  keywords: string;
  notes: string;
  active: boolean;
  trackStock: boolean;
  stockQuantity: string;
  lowStockThreshold: string;
  featured: boolean;
};

const emptyProduct: ProductDraft = {
  categoryId: "",
  name: "",
  slug: "",
  shortDescription: "",
  description: "",
  price: "",
  costPrice: "0",
  compareAtPrice: "",
  promotionActive: false,
  badge: "",
  material: "",
  dimensions: "",
  productionTime: "",
  features: "",
  keywords: "",
  notes: "",
  active: true,
  trackStock: false,
  stockQuantity: "0",
  lowStockThreshold: "3",
  featured: false,
};

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// Aceita tanto 99.99 quanto 99,99, inclusive quando o valor é digitado
// diretamente no painel com a configuração regional do navegador em pt-BR.
function parseMoney(value: string) {
  const normalized = value.trim().replace(/\s/g, "");
  if (!normalized) return Number.NaN;
  return Number(normalized.includes(",")
    ? normalized.replace(/\./g, "").replace(",", ".")
    : normalized);
}

function splitList(value: string) {
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function customerWhatsAppUrl(phone: string, customerName: string, orderId: string, trackingUrl = "") {
  const digits = phone.replace(/\D/g, "");
  const internationalPhone = digits.length <= 11 ? `55${digits}` : digits;
  const message = `Olá, ${customerName}! Sobre seu pedido ${orderId.slice(0, 8).toUpperCase()} da Criar3D.01. Acompanhe aqui: ${trackingUrl}`;
  return `https://wa.me/${internationalPhone}?text=${encodeURIComponent(message)}`;
}

function AdminPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [bootstrapChecked, setBootstrapChecked] = useState(false);
  const [hasAdmins, setHasAdmins] = useState(true);
  const [bootstrapError, setBootstrapError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [signupNotice, setSignupNotice] = useState("");
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovementRow[]>([]);
  const [inventorySummary, setInventorySummary] = useState<InventorySummaryRow[]>([]);
  const [ordersError, setOrdersError] = useState("");
  const [inventoryError, setInventoryError] = useState("");
  const [activeSection, setActiveSection] = useState<"products" | "orders" | "inventory" | "audit">("products");
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [draft, setDraft] = useState<ProductDraft>(emptyProduct);
  const [optionDrafts, setOptionDrafts] = useState<OptionDraft[]>([]);
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [busy, setBusy] = useState(false);
  const [pageError, setPageError] = useState("");
  const [notice, setNotice] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [productVisibility, setProductVisibility] = useState<"all" | "published" | "draft">("all");
  const [orderQuery, setOrderQuery] = useState("");
  const [orderPayment, setOrderPayment] = useState<"all" | "approved" | "pending" | "rejected">("all");
  const [orderStatusFilter, setOrderStatusFilter] = useState<"all" | OrderRow["status"]>("all");
  const [shippingTrackingDrafts, setShippingTrackingDrafts] = useState<Record<string, string>>({});
  const siteOrigin = typeof window === "undefined" ? "" : window.location.origin;
  const [manualOrder, setManualOrder] = useState({ name: "", whatsapp: "", city: "", state: "ES", item: "", quantity: "1", price: "" });

  useEffect(() => {
    let active = true;
    void database.rpc("catalog_has_admins").then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setBootstrapError("Não foi possível verificar a configuração inicial. Aplique o arquivo supabase/admin.sql no SQL Editor do Supabase.");
      } else {
        setHasAdmins(data === true);
      }
      setBootstrapChecked(true);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setAuthReady(true);
      }
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!session) {
      setIsAdmin(false);
      setCheckingAdmin(false);
      return;
    }
    setCheckingAdmin(true);
    void database.rpc("is_catalog_admin").then(({ data, error }) => {
      if (!active) return;
      setIsAdmin(!error && data === true);
      setCheckingAdmin(false);
      if (error) setPageError("Aplique supabase/admin.sql e autorize sua conta para liberar o painel.");
    });
    return () => {
      active = false;
    };
  }, [session?.user.id]);

  useEffect(() => {
    if (isAdmin) void loadDashboard();
  }, [isAdmin]);

  async function loadDashboard() {
    setPageError("");
    const [categoryResult, productResult, orderResult, inventoryResult, inventorySummaryResult, nfcResult, auditResult] = await Promise.all([
      database.from("categories").select("*").order("sort_order").order("name"),
      database.rpc("admin_list_products"),
      database.from("catalog_orders").select("*").order("created_at", { ascending: false }).limit(100),
      database.from("catalog_inventory_movements").select("*").order("created_at", { ascending: false }).limit(100),
      database.rpc("catalog_inventory_summary"),
      database.from("nfc_paginas").select("pedido_id,codigo_publico").not("pedido_id", "is", null),
      database.from("catalog_admin_audit").select("*").order("created_at", { ascending: false }).limit(100),
    ]);
    if (categoryResult.error || productResult.error) {
      setPageError(categoryResult.error?.message || productResult.error?.message || "Falha ao carregar o painel.");
      return;
    }
    setAuditRows(auditResult.error ? [] : (auditResult.data as AuditRow[]));
    setCategories(categoryResult.data as CategoryRow[]);
    setProducts(productResult.data as ProductRow[]);
    if (orderResult.error) {
      setOrders([]);
      setOrdersError("Aplique supabase/orders.sql para ativar o histórico de pedidos.");
    } else {
      const nfcByOrder = new Map<string, string>((nfcResult.data ?? []).map((page: { pedido_id: string | null; codigo_publico: string }) => [page.pedido_id ?? "", page.codigo_publico]));
      setOrders((orderResult.data as unknown as OrderRow[]).map((order) => ({ ...order, nfc_public_code: nfcByOrder.get(order.order_id) ?? null })));
      setOrdersError("");
    }
    if (inventoryResult.error || inventorySummaryResult.error) {
      setInventoryMovements([]);
      setInventorySummary([]);
      setInventoryError("Aplique supabase/inventory.sql para ativar o controle e o histórico do estoque.");
    } else {
      setInventoryMovements(inventoryResult.data as InventoryMovementRow[]);
      setInventorySummary(inventorySummaryResult.data as InventorySummaryRow[]);
      setInventoryError("");
    }
    setDraft((current) => ({
      ...current,
      categoryId: current.categoryId || (categoryResult.data as CategoryRow[])[0]?.id || "",
    }));
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setLoginError(error.message);
    setLoginBusy(false);
  }

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginBusy(true);
    setLoginError("");
    setSignupNotice("");
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${window.location.origin}/admin` },
    });
    if (error) {
      setLoginError(error.message);
      setLoginBusy(false);
      return;
    }
    if (data.session) {
      const { data: claimed, error: claimError } = await database.rpc("claim_first_catalog_admin");
      if (claimError) {
        setLoginError("A conta foi criada, mas não foi possível ativar o primeiro administrador. Confira se supabase/admin.sql foi aplicado.");
      } else if (claimed) {
        setIsAdmin(true);
        setHasAdmins(true);
        setSignupNotice("Conta criada e primeiro administrador ativado.");
      } else {
        setHasAdmins(true);
        setSignupNotice("A conta foi criada, mas o primeiro administrador já foi configurado por outra conta.");
      }
    } else {
      setSignupNotice("Conta criada. Confirme o e-mail e depois entre para concluir a ativação do primeiro administrador.");
    }
    setLoginBusy(false);
  }

  async function claimFirstAdmin() {
    setLoginBusy(true);
    setLoginError("");
    const { data, error } = await database.rpc("claim_first_catalog_admin");
    if (error) {
      setLoginError("Não foi possível ativar o primeiro administrador. Confira se supabase/admin.sql foi aplicado.");
    } else if (data) {
      setIsAdmin(true);
      setHasAdmins(true);
    } else {
      setHasAdmins(true);
      setLoginError("O primeiro administrador já foi cadastrado por outra conta.");
    }
    setLoginBusy(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setProducts([]);
    setCategories([]);
  }

  async function updateOrderStatus(orderId: string, status: OrderRow["status"]) {
    setPageError("");
    setOrders((current) => current.map((order) => order.order_id === orderId ? { ...order, status } : order));
    const { error } = await database.rpc("set_catalog_order_status", {
      p_order_id: orderId,
      p_status: status,
    });
    if (error) {
      await loadDashboard();
      setPageError(error.message.includes("Not enough stock")
        ? error.message
        : "Não foi possível atualizar o pedido. Confira supabase/orders.sql e supabase/inventory.sql.");
      return;
    }
    await loadDashboard();
  }

  async function deleteOrder(order: OrderRow) {
    if (!window.confirm(`Excluir definitivamente o pedido ${order.order_id.slice(0, 8).toUpperCase()}? Esta ação não pode ser desfeita.`)) return;
    setBusy(true); setPageError(""); setNotice("");
    const { error } = await database.rpc("admin_delete_catalog_order", { p_order_id: order.order_id });
    if (error) setPageError(`Não foi possível excluir o pedido: ${error.message}`);
    else { setNotice("Pedido excluído."); await loadDashboard(); }
    setBusy(false);
  }

  function orderTrackingUrl(order: OrderRow) {
    return order.tracking_code ? `${siteOrigin}/pedido/${order.tracking_code}` : "";
  }

  function orderNfcUrl(order: OrderRow) {
    return order.nfc_public_code ? `${siteOrigin}/p/${order.nfc_public_code}` : "";
  }

  async function toggleOrderNfc(order: OrderRow) {
    setBusy(true); setPageError(""); setNotice("");
    const { error } = order.nfc_public_code
      ? await database.rpc("admin_detach_nfc_page_from_order", { p_order_id: order.order_id })
      : await database.rpc("admin_create_nfc_page", {
        p_produto_slug: order.items[0]?.productId ?? null,
        p_nome_exibicao: `NFC - ${order.customer.name}`,
        p_pedido_id: order.order_id,
      });
    if (error) {
      setPageError("Não foi possível atualizar o NFC deste pedido. Execute novamente o arquivo supabase/nfc.sql.");
    } else {
      setNotice(order.nfc_public_code ? "NFC removido do acompanhamento." : "NFC criado e vinculado ao pedido.");
      await loadDashboard();
    }
    setBusy(false);
  }

  async function copyTrackingLink(order: OrderRow) {
    const url = orderTrackingUrl(order);
    if (!url) { setPageError("Este pedido ainda não tem link. Execute novamente supabase/orders.sql para gerar links para pedidos antigos."); return; }
    await navigator.clipboard.writeText(url);
    setNotice("Link de acompanhamento copiado.");
  }

  async function downloadNfcQr(order: OrderRow) {
    const url = orderNfcUrl(order);
    if (!url) {
      setPageError("Este pedido ainda não tem uma página de mídia/NFC.");
      return;
    }
    try {
      const dataUrl = await QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: "M" });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `midia-nfc-${order.nfc_public_code}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setNotice("QR Code da página de mídia baixado.");
    } catch {
      setPageError("Não foi possível gerar o QR Code.");
    }
  }

  async function saveShippingTracking(order: OrderRow) {
    const code = (shippingTrackingDrafts[order.order_id] ?? order.shipping_tracking_code ?? "").trim();
    setBusy(true); setPageError(""); setNotice("");
    const { error } = await database.rpc("set_catalog_order_shipping_tracking", {
      p_order_id: order.order_id,
      p_tracking_code: code,
    });
    if (error) setPageError(`Não foi possível salvar o rastreio: ${error.message}. Execute supabase/shipping-tracking.sql.`);
    else { setNotice("Código de rastreio salvo."); await loadDashboard(); }
    setBusy(false);
  }

  function exportOrdersCsv() {
    const headers = ["pedido", "data", "cliente", "whatsapp", "cidade", "uf", "status", "pagamento", "valor", "acompanhamento", "nfc"];
    const rows = visibleOrders.map((order) => [
      order.order_id.slice(0, 8).toUpperCase(),
      new Date(order.created_at).toLocaleString("pt-BR"),
      order.customer.name,
      order.customer.whatsapp,
      order.customer.city,
      order.customer.state,
      orderStatusLabels[order.status],
      order.payment_status ?? "pending",
      Number(order.subtotal).toFixed(2).replace(".", ","),
      orderTrackingUrl(order),
      orderNfcUrl(order),
    ]);
    const csv = [headers, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(";")).join("\r\n");
    const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pedidos-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice(`${rows.length} pedido(s) exportado(s).`);
  }

  async function createManualOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const quantity = Number(manualOrder.quantity);
    const price = Number(manualOrder.price);
    if (!manualOrder.name.trim() || !manualOrder.whatsapp.trim() || !manualOrder.city.trim() || !manualOrder.item.trim() || !Number.isInteger(quantity) || quantity < 1 || price < 0) {
      setPageError("Preencha cliente, WhatsApp, cidade, produto, quantidade e preço corretamente.");
      return;
    }
    setBusy(true); setPageError(""); setNotice("");
    const orderId = crypto.randomUUID();
    const payload = {
      orderId,
      customer: { name: manualOrder.name.trim(), whatsapp: manualOrder.whatsapp.trim(), city: manualOrder.city.trim(), state: manualOrder.state.toUpperCase(), cep: "", address: "", number: "", complement: "" },
      items: [{ productId: `manual-${orderId}`, name: manualOrder.item.trim(), quantity, unitPrice: price, subtotal: quantity * price, selectedOptions: {} }],
      notes: "Pedido cadastrado manualmente pelo administrador.", subtotal: quantity * price, createdAt: new Date().toISOString(),
    };
    const { error } = await database.rpc("record_catalog_order", { p_order: payload });
    if (error) setPageError("Não foi possível cadastrar o pedido avulso. Confira se supabase/orders.sql foi aplicado.");
    else { setManualOrder({ name: "", whatsapp: "", city: "", state: "ES", item: "", quantity: "1", price: "" }); setNotice("Pedido avulso cadastrado com link de acompanhamento."); await loadDashboard(); }
    setBusy(false);
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = categoryName.trim();
    const slug = slugify(name);
    if (!name || !slug) return;
    setBusy(true);
    setPageError("");
    const { data, error } = await database
      .from("categories")
      .insert({ name, slug, sort_order: categories.length, is_active: true })
      .select("*")
      .single();
    if (error) setPageError(error.message);
    else {
      const category = data as CategoryRow;
      setCategories((current) => [...current, category]);
      setDraft((current) => ({ ...current, categoryId: current.categoryId || category.id }));
      setCategoryName("");
      setNotice("Categoria criada.");
    }
    setBusy(false);
  }

  function editProduct(product: ProductRow) {
    setLoadingOptions(true);
    setEditingId(product.id);
    setDraft({
      categoryId: product.category_id,
      name: product.name,
      slug: product.slug,
      shortDescription: product.short_description,
      description: product.description,
      price: String(product.price),
      costPrice: String(product.cost_price ?? 0),
      compareAtPrice: product.compare_at_price == null ? "" : String(product.compare_at_price),
      promotionActive: Number(product.compare_at_price) > Number(product.price),
      badge: product.badge ?? "",
      material: product.material ?? "",
      dimensions: product.dimensions ?? "",
      productionTime: product.production_time ?? "",
      features: (product.features ?? []).join("\n"),
      keywords: (product.keywords ?? []).join(", "),
      notes: product.notes ?? "",
      active: product.is_active,
      trackStock: product.track_stock,
      stockQuantity: String(product.stock_quantity),
      lowStockThreshold: String(product.low_stock_threshold),
      featured: product.is_featured,
    });
    setFiles([]);
    setOptionDrafts([]);
    setVariantDrafts([]);
    void database
      .from("product_options")
      .select("option_key,label,option_type,option_values,is_required")
      .eq("product_id", product.id)
      .order("sort_order")
      .then(({ data, error }) => {
        if (error) {
          setPageError(error.message);
          setLoadingOptions(false);
          return;
        }
        setOptionDrafts(
          (data ?? []).map((option) => ({
            key: option.option_key,
            label: option.label,
            type: option.option_type,
            values: (option.option_values ?? []).join(", "),
            required: option.is_required,
          })),
        );
        void database
          .from("product_variants")
          .select("name,color,price,compare_at_price,shopee_id,shopee_url,stock_quantity")
          .eq("product_id", product.id)
          .order("sort_order")
          .then(({ data }) => {
            setVariantDrafts((data ?? []).map((variant) => ({
              name: variant.name,
              color: variant.color ?? "",
              price: String(variant.price),
              compareAtPrice: variant.compare_at_price == null ? "" : String(variant.compare_at_price),
              shopeeId: variant.shopee_id ?? "",
              shopeeUrl: variant.shopee_url ?? "",
              stockQuantity: String(variant.stock_quantity ?? 0),
            })));
          })
          .finally(() => setLoadingOptions(false));
      });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetProductForm() {
    setEditingId(null);
    setDraft({ ...emptyProduct, categoryId: categories[0]?.id ?? "" });
    setOptionDrafts([]);
    setVariantDrafts([]);
    setFiles([]);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setPageError("");
    setNotice("");
    const invalidFile = files.find(
      (file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024,
    );
    if (invalidFile) {
      setPageError("Use imagens JPG, PNG ou WebP de até 5 MB.");
      setBusy(false);
      return;
    }
    const productPrice = parseMoney(draft.price);
    const costPrice = parseMoney(draft.costPrice);
    const compareAtPrice = parseMoney(draft.compareAtPrice);
    if (!Number.isFinite(productPrice) || productPrice < 0) {
      setPageError("Informe um preço atual válido, por exemplo: 99,99.");
      setBusy(false);
      return;
    }
    if (!Number.isFinite(costPrice) || costPrice < 0) {
      setPageError("Informe um custo válido para calcular o lucro."); setBusy(false); return;
    }
    if (draft.promotionActive && (!Number.isFinite(compareAtPrice) || compareAtPrice <= productPrice)) {
      setPageError(`O preço anterior precisa ser maior que o preço atual (R$ ${productPrice.toFixed(2).replace(".", ",")}).`);
      setBusy(false);
      return;
    }
    if (
      !Number.isInteger(Number(draft.stockQuantity)) || Number(draft.stockQuantity) < 0 ||
      !Number.isInteger(Number(draft.lowStockThreshold)) || Number(draft.lowStockThreshold) < 0
    ) {
      setPageError("Estoque e limite mínimo devem ser números inteiros iguais ou maiores que zero.");
      setBusy(false);
      return;
    }
    const currentImageCount = editingId
      ? await database
          .from("product_images")
          .select("id", { count: "exact", head: true })
          .eq("product_id", editingId)
      : { count: 0, error: null };
    if (currentImageCount.error) {
      setPageError(currentImageCount.error.message);
      setBusy(false);
      return;
    }
    if ((currentImageCount.count ?? 0) + files.length > 10) {
      setPageError("Cada produto pode ter no máximo 10 imagens. Remova imagens antigas antes de adicionar outras.");
      setBusy(false);
      return;
    }

    const productValues = {
      category_id: draft.categoryId,
      slug: slugify(draft.slug || draft.name),
      name: draft.name.trim(),
      short_description: draft.shortDescription.trim(),
      description: draft.description.trim(),
      price: productPrice,
      cost_price: costPrice,
      compare_at_price: draft.promotionActive ? compareAtPrice : null,
      is_active: draft.active,
      track_stock: draft.trackStock,
      low_stock_threshold: Math.max(0, Number(draft.lowStockThreshold) || 0),
      is_featured: draft.featured,
      badge: draft.badge.trim() || null,
      material: draft.material.trim() || null,
      dimensions: draft.dimensions.trim() || null,
      production_time: draft.productionTime.trim() || null,
      features: splitList(draft.features),
      notes: draft.notes.trim() || null,
      keywords: splitList(draft.keywords),
    };
    let productId = editingId;
    if (editingId) {
      const { error } = await database.from("products").update(productValues).eq("id", editingId);
      if (error) {
        setPageError(error.message);
        setBusy(false);
        return;
      }
    } else {
      const { data, error } = await database.from("products").insert(productValues).select("id").single();
      if (error || !data) {
        setPageError(error?.message || "Não foi possível criar o produto.");
        setBusy(false);
        return;
      }
      productId = data.id;
    }

    try {
      const newImages = [];
      for (const [index, file] of files.entries()) {
        if (!session?.access_token) throw new Error("Sua sessão expirou. Entre novamente no painel.");
        const upload = await createAdminProductImageUpload({ data: {
          accessToken: session.access_token,
          productId,
          fileName: file.name,
          contentType: file.type as "image/jpeg" | "image/png" | "image/webp",
          size: file.size,
        } });
        const response = await fetch(upload.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
        if (!response.ok) throw new Error("Não foi possível enviar uma das imagens para o R2.");
        newImages.push({
          product_id: productId,
          url: upload.publicUrl,
          alt: draft.name.trim(),
          sort_order: (currentImageCount.count ?? 0) + index,
          is_cover: (currentImageCount.count ?? 0) === 0 && index === 0,
        });
      }
      if (newImages.length) {
        const { error } = await database.from("product_images").insert(newImages);
        if (error) throw error;
      }
      const { error: clearOptionsError } = await database.from("product_options").delete().eq("product_id", productId);
      if (clearOptionsError) throw clearOptionsError;
      const options = optionDrafts
        .filter((option) => option.key.trim() && option.label.trim())
        .map((option, index) => ({
          product_id: productId,
          option_key: slugify(option.key).replace(/-/g, "_").replace(/^(\d)/, "option_$1"),
          label: option.label.trim(),
          option_type: option.type,
          option_values: option.type === "select" ? splitList(option.values) : [],
          is_required: option.required,
          sort_order: index,
        }));
      if (options.length) {
        const { error } = await database.from("product_options").insert(options);
        if (error) throw error;
      }
      const { error: clearVariantsError } = await database.from("product_variants").delete().eq("product_id", productId);
      if (clearVariantsError && !clearVariantsError.message.includes("does not exist")) throw clearVariantsError;
      const variants = variantDrafts
        .filter((variant) => variant.name.trim() && Number.isFinite(parseMoney(variant.price)) && parseMoney(variant.price) >= 0)
        .map((variant, index) => ({
          product_id: productId,
          name: variant.name.trim(),
          color: variant.color.trim() || null,
          price: parseMoney(variant.price),
          compare_at_price: variant.compareAtPrice.trim() ? parseMoney(variant.compareAtPrice) : null,
          shopee_id: variant.shopeeId.trim() || null,
          shopee_url: variant.shopeeUrl.trim() || null,
          stock_quantity: Math.max(0, Math.floor(Number(variant.stockQuantity) || 0)),
          sort_order: index,
        }));
      if (variants.length) {
        const { error } = await database.from("product_variants").insert(variants);
        if (error && !error.message.includes("does not exist")) throw error;
      }
      const { error: stockError } = await database.rpc("adjust_catalog_stock", {
        p_product_id: productId,
        p_new_quantity: Math.max(0, Math.floor(Number(draft.stockQuantity) || 0)),
      });
      if (stockError) throw stockError;
      setNotice(editingId ? "Produto atualizado." : "Produto cadastrado.");
      resetProductForm();
      await loadDashboard();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Falha ao salvar imagens ou opções do produto.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleProduct(product: ProductRow) {
    const { error } = await database
      .from("products")
      .update({ is_active: !product.is_active })
      .eq("id", product.id);
    if (error) setPageError(error.message);
    else await loadDashboard();
  }

  async function deleteProduct(product: ProductRow) {
    if (!window.confirm(`Excluir definitivamente o produto "${product.name}"? Esta ação não pode ser desfeita.`)) return;
    setBusy(true);
    setPageError("");
    const { error } = await database.from("products").delete().eq("id", product.id);
    if (error) setPageError("Não foi possível excluir o produto. Verifique se existem pedidos usando este produto.");
    else {
      if (editingId === product.id) resetProductForm();
      setNotice("Produto excluído.");
      await loadDashboard();
    }
    setBusy(false);
  }

  const normalizedProductQuery = productQuery.trim().toLocaleLowerCase("pt-BR");
  const visibleProducts = products.filter((product) => {
    const matchesQuery = !normalizedProductQuery || [product.name, product.slug, product.short_description]
      .join(" ")
      .toLocaleLowerCase("pt-BR")
      .includes(normalizedProductQuery);
    const matchesVisibility = productVisibility === "all"
      || (productVisibility === "published" && product.is_active)
      || (productVisibility === "draft" && !product.is_active);
    return matchesQuery && matchesVisibility;
  });
  const normalizedOrderQuery = orderQuery.trim().toLocaleLowerCase("pt-BR");
  const visibleOrders = orders.filter((order) => {
    const matchesQuery = !normalizedOrderQuery || [
      order.customer.name,
      order.customer.whatsapp,
      order.order_id,
      order.customer.city,
    ].join(" ").toLocaleLowerCase("pt-BR").includes(normalizedOrderQuery);
    const matchesPayment = orderPayment === "all" || order.payment_status === orderPayment;
    const matchesStatus = orderStatusFilter === "all" || order.status === orderStatusFilter;
    return matchesQuery && matchesPayment && matchesStatus;
  });
  const approvedOrders = orders.filter((order) => order.payment_status === "approved");
  const pendingOrders = orders.filter((order) => order.payment_status !== "approved");
  const approvedRevenue = approvedOrders.reduce((total, order) => total + Number(order.subtotal), 0);
  const estimatedProfit = approvedOrders.reduce((total, order) => total + order.items.reduce((lineTotal, item) => {
    const product = products.find((candidate) => candidate.id === item.productId);
    return lineTotal + Number(item.subtotal) - (Number(product?.cost_price ?? 0) * item.quantity);
  }, 0), 0);
  const lowStockCount = products.filter((product) => product.track_stock && product.stock_quantity <= product.low_stock_threshold).length;

  if (!authReady || !bootstrapChecked || checkingAdmin) {
    return <main className="mx-auto min-h-[70vh] max-w-5xl px-4 py-16">Carregando administração…</main>;
  }

  if (!session) {
    return (
      <main className="mx-auto flex min-h-[80vh] max-w-md items-center px-4 py-12">
        <section className="w-full rounded-2xl border bg-card p-7 shadow-sm">
          <Link to="/catalogo" className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground">
            <ArrowLeft size={16} /> Voltar à loja
          </Link>
          <div className="mb-6 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck />
          </div>
          <h1 className="text-2xl font-bold">Área administrativa</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {hasAdmins ? "Entre com a conta autorizada para gerenciar o catálogo." : "Ainda não há administrador. Crie a primeira conta administrativa da loja."}
          </p>
          {bootstrapError && <p className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{bootstrapError}</p>}
          <form className="mt-6 space-y-4" onSubmit={isSigningUp ? signUp : signIn}>
            <label className="block space-y-2 text-sm font-medium">
              E-mail
              <Input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
            </label>
            <label className="block space-y-2 text-sm font-medium">
              Senha
              <Input type="password" autoComplete={isSigningUp ? "new-password" : "current-password"} minLength={isSigningUp ? 8 : undefined} required value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            {loginError && <p className="text-sm text-destructive">{loginError}</p>}
            {signupNotice && <p className="text-sm text-primary">{signupNotice}</p>}
            <Button className="w-full" type="submit" disabled={loginBusy}>
              {loginBusy ? "Aguarde…" : isSigningUp ? "Criar primeiro administrador" : "Entrar"}
            </Button>
          </form>
          {!hasAdmins && <p className="mt-4 text-xs leading-relaxed text-muted-foreground">O primeiro cadastro que confirmar o e-mail e concluir a ativação ficará como administrador. Depois disso, o cadastro inicial será fechado.</p>}
          {!bootstrapError && !hasAdmins && <button type="button" className="mt-4 text-sm text-primary underline-offset-4 hover:underline" onClick={() => { setIsSigningUp(!isSigningUp); setLoginError(""); setSignupNotice(""); }}>
            {isSigningUp ? "Já tem uma conta? Entrar" : "Criar a primeira conta de administrador"}
          </button>}
        </section>
      </main>
    );
  }

  if (!isAdmin) {
    if (!hasAdmins) {
      return (
        <main className="mx-auto flex min-h-[80vh] max-w-md items-center px-4 py-12">
          <section className="w-full rounded-2xl border bg-card p-7 shadow-sm">
            <ShieldCheck className="mb-4 text-primary" />
            <h1 className="text-2xl font-bold">Ativar primeiro administrador</h1>
            <p className="mt-2 text-sm text-muted-foreground">Não há administrador cadastrado. Se esta é sua loja, ative sua conta como o primeiro administrador.</p>
            {loginError && <p className="mt-4 text-sm text-destructive">{loginError}</p>}
            <Button className="mt-5 w-full" onClick={() => void claimFirstAdmin()} disabled={loginBusy}>{loginBusy ? "Ativando…" : "Ativar como primeiro administrador"}</Button>
            <Button className="mt-2 w-full" variant="ghost" onClick={signOut}>Sair</Button>
          </section>
        </main>
      );
    }
    return (
      <main className="mx-auto min-h-[70vh] max-w-2xl px-4 py-14">
        <section className="rounded-2xl border bg-card p-7">
          <ShieldCheck className="mb-4 text-primary" />
          <h1 className="text-2xl font-bold">Conta sem permissão administrativa</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            A conta {session.user.email} entrou, mas ainda não foi autorizada para gerenciar o catálogo.
          </p>
          <pre className="mt-5 overflow-auto rounded-lg bg-muted p-4 text-xs">{`insert into public.catalog_admins (user_id)\nvalues ('${session.user.id}')\non conflict (user_id) do nothing;`}</pre>
          <div className="mt-5 flex gap-3">
            <Button variant="outline" asChild><Link to="/catalogo">Voltar à loja</Link></Button>
            <Button variant="ghost" onClick={signOut}>Sair</Button>
          </div>
        </section>
      </main>
    );
  }

  if (pathname === "/admin/nfc") {
    return <Outlet />;
  }

  return (
    <main className="mx-auto min-h-screen max-w-7xl px-4 py-8 md:px-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Criar3D.01</p>
          <h1 className="mt-1 text-3xl font-bold">Administração</h1>
          <p className="mt-1 text-sm text-muted-foreground">Produtos, categorias e imagens da loja.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild><Link to="/admin/nfc"><ShieldCheck /> Páginas NFC</Link></Button>
          <Button variant="outline" asChild><Link to="/catalogo"><Box /> Ver loja</Link></Button>
          <Button variant="ghost" onClick={signOut}><LogOut /> Sair</Button>
        </div>
      </header>

      {(pageError || notice) && (
        <div className={`mb-5 rounded-lg border px-4 py-3 text-sm ${pageError ? "border-destructive/40 text-destructive" : "border-primary/30 text-primary"}`}>
          {pageError || notice}
        </div>
      )}

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Seções administrativas">
        <Button variant={activeSection === "products" ? "default" : "outline"} onClick={() => setActiveSection("products")}>
          <Box size={16} /> Produtos e categorias
        </Button>
        <Button variant={activeSection === "orders" ? "default" : "outline"} onClick={() => setActiveSection("orders")}>
          <ClipboardList size={16} /> Histórico de pedidos ({orders.length})
        </Button>
        <Button variant={activeSection === "inventory" ? "default" : "outline"} onClick={() => setActiveSection("inventory")}>
          <Boxes size={16} /> Estoque
        </Button>
        <Button variant={activeSection === "audit" ? "default" : "outline"} onClick={() => setActiveSection("audit")}>
          <Clipboard size={16} /> Auditoria ({auditRows.length})
        </Button>
      </nav>

      {activeSection === "orders" ? (
        <section className="space-y-4">
          <header className="rounded-2xl border bg-card p-5 shadow-sm md:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">Histórico de pedidos</h2>
                <p className="mt-1 text-sm text-muted-foreground">{visibleOrders.length} pedido(s) encontrado(s). O painel exibe até os últimos 100.</p>
              </div>
              <div className="flex gap-2"><Button variant="outline" onClick={exportOrdersCsv}><Download size={15} /> Exportar CSV</Button><Button variant="outline" onClick={() => void loadDashboard()}>Atualizar</Button></div>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-primary/5 p-4"><p className="text-xs text-muted-foreground">Receita aprovada</p><strong className="mt-1 block text-xl text-primary">{money(approvedRevenue)}</strong></div>
              <div className="rounded-xl bg-amber-500/5 p-4"><p className="text-xs text-muted-foreground">Aguardando pagamento</p><strong className="mt-1 block text-xl">{pendingOrders.length}</strong></div>
              <div className="rounded-xl bg-emerald-500/5 p-4"><p className="text-xs text-muted-foreground">Pagamentos aprovados</p><strong className="mt-1 block text-xl">{approvedOrders.length}</strong></div>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px]">
              <label className="relative block"><Search size={16} className="absolute left-3 top-3 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar por cliente, WhatsApp ou pedido" value={orderQuery} onChange={(event) => setOrderQuery(event.target.value)} /></label>
              <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={orderPayment} onChange={(event) => setOrderPayment(event.target.value as typeof orderPayment)}><option value="all">Todos pagamentos</option><option value="approved">Aprovados</option><option value="pending">Pendentes</option><option value="rejected">Recusados</option></select>
              <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={orderStatusFilter} onChange={(event) => setOrderStatusFilter(event.target.value as typeof orderStatusFilter)}><option value="all">Todos status</option><option value="received">Recebidos</option><option value="paid">Pagos</option><option value="processing">Em produção</option><option value="ready">Prontos</option><option value="shipped">Enviados</option><option value="completed">Concluídos</option><option value="cancelled">Cancelados</option></select>
            </div>
            <details className="mt-4 rounded-xl border bg-muted/20 p-4"><summary className="cursor-pointer text-sm font-semibold">Cadastrar pedido avulso</summary><form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={createManualOrder}><Input required placeholder="Nome do cliente" value={manualOrder.name} onChange={(event) => setManualOrder({ ...manualOrder, name: event.target.value })} /><Input required placeholder="WhatsApp" value={manualOrder.whatsapp} onChange={(event) => setManualOrder({ ...manualOrder, whatsapp: event.target.value })} /><Input required placeholder="Cidade" value={manualOrder.city} onChange={(event) => setManualOrder({ ...manualOrder, city: event.target.value })} /><Input required maxLength={2} placeholder="UF" value={manualOrder.state} onChange={(event) => setManualOrder({ ...manualOrder, state: event.target.value.toUpperCase() })} /><div className="md:col-span-2"><Input required list="admin-product-options" placeholder="Pesquisar produto vendido" value={manualOrder.item} onChange={(event) => { const item = event.target.value; const product = products.find((candidate) => candidate.name === item); setManualOrder((current) => ({ ...current, item, price: product ? String(Number(product.price)) : current.price })); }} /><datalist id="admin-product-options">{products.filter((product) => product.is_active).map((product) => <option key={product.id} value={product.name}>{money(Number(product.price))}</option>)}</datalist></div><Input required type="number" min="1" step="1" placeholder="Quantidade" value={manualOrder.quantity} onChange={(event) => setManualOrder({ ...manualOrder, quantity: event.target.value })} /><Input required type="number" min="0" step="0.01" placeholder="Preço total por unidade" value={manualOrder.price} onChange={(event) => setManualOrder({ ...manualOrder, price: event.target.value })} /><Button className="md:col-span-2" type="submit" disabled={busy}><Plus size={15} /> Cadastrar venda e gerar link</Button></form></details>
          </header>
          {ordersError && <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-800">{ordersError}</p>}
          {!ordersError && !visibleOrders.length && <p className="rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">Nenhum pedido encontrado.</p>}
          {!ordersError && visibleOrders.map((order) => (
            <article key={order.order_id} className="rounded-2xl border bg-card p-5 shadow-sm md:p-7">
              <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div>
                  <h3 className="text-lg font-semibold">{order.customer.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Pedido {order.order_id.slice(0, 8).toUpperCase()} · {new Date(order.created_at).toLocaleString("pt-BR")}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <strong className="text-lg text-primary">{money(Number(order.subtotal))}</strong>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${orderStatusClasses[order.status ?? "received"]}`}>
                    {orderStatusLabels[order.status ?? "received"]}
                  </span>
                  <select aria-label={`Status do pedido ${order.order_id.slice(0, 8)}`} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={order.status ?? "received"} onChange={(event) => void updateOrderStatus(order.order_id, event.target.value as OrderRow["status"])}>
                    {(order.status === "received"
                      ? [["received", "Recebido"], ["paid", "Pago"], ["processing", "Em produção"], ["cancelled", "Cancelado"]]
                      : order.status === "paid"
                      ? [["paid", "Pago"], ["processing", "Em produção"], ["cancelled", "Cancelado"]]
                      : order.status === "processing"
                      ? [["processing", "Em produção"], ["ready", "Pronto"], ["shipped", "Enviado"], ["cancelled", "Cancelado"]]
                        : order.status === "ready"
                          ? [["ready", "Pronto"], ["shipped", "Enviado"], ["cancelled", "Cancelado"]]
                          : order.status === "shipped"
                            ? [["shipped", "Enviado"], ["completed", "Concluído"]]
                            : [[order.status, order.status === "completed" ? "Concluído" : "Cancelado"]]
                    ).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                  <Button size="icon" variant="ghost" className="text-destructive" aria-label="Excluir pedido" title="Excluir pedido" onClick={() => void deleteOrder(order)} disabled={busy}><Trash2 size={16} /></Button>
                </div>
              </header>
              <div className="grid gap-5 py-4 md:grid-cols-2">
                <div className="space-y-1 text-sm">
                  <h4 className="font-semibold">Contato e entrega</h4>
                  <p>WhatsApp: {order.customer.whatsapp}</p>
                  <p>{order.customer.city} — {order.customer.state}{order.customer.cep ? ` · CEP ${order.customer.cep}` : ""}</p>
                  {(order.customer.address || order.customer.number || order.customer.complement) && <p>{[order.customer.address, order.customer.number, order.customer.complement].filter(Boolean).join(", ")}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" asChild><a href={customerWhatsAppUrl(order.customer.whatsapp, order.customer.name, order.order_id, orderTrackingUrl(order))} target="_blank" rel="noreferrer">Chamar no WhatsApp</a></Button>
                    <Button size="sm" variant="outline" onClick={() => void copyTrackingLink(order)}><Link2 size={15} /> Copiar acompanhamento</Button>
                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input px-3 text-sm font-medium">
                      <input type="checkbox" checked={Boolean(order.nfc_public_code)} onChange={() => void toggleOrderNfc(order)} disabled={busy} />
                      Pedido com NFC
                    </label>
                  </div>
                  {orderTrackingUrl(order) && <a className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary" href={orderTrackingUrl(order)} target="_blank" rel="noreferrer"><Clipboard size={13} /> Abrir link do cliente</a>}
                  {orderNfcUrl(order) && <><a className="mt-2 ml-3 inline-flex items-center gap-1 text-xs font-semibold text-amber-700" href={orderNfcUrl(order)} target="_blank" rel="noreferrer"><Sparkles size={13} /> Abrir página da mídia</a><button type="button" className="mt-2 ml-3 inline-flex items-center gap-1 text-xs font-semibold text-amber-700" onClick={() => void downloadNfcQr(order)}><QrCode size={13} /> Baixar QR da mídia</button></>}
                  {order.status === "shipped" && <div className="mt-3 flex flex-wrap items-end gap-2"><label className="grid gap-1 text-xs font-semibold"><span>Número de rastreio</span><Input className="h-9 w-64" placeholder="Ex.: Jadlog, Correios..." value={shippingTrackingDrafts[order.order_id] ?? order.shipping_tracking_code ?? ""} onChange={(event) => setShippingTrackingDrafts((current) => ({ ...current, [order.order_id]: event.target.value }))} /></label><Button size="sm" variant="outline" onClick={() => void saveShippingTracking(order)} disabled={busy}>Salvar rastreio</Button></div>}
                </div>
                <div className="space-y-2 text-sm">
                  <h4 className="font-semibold">Itens do pedido</h4>
                  <ul className="space-y-2">
                    {order.items.map((item, index) => (
                      <li key={`${order.order_id}-${index}`} className="border-b pb-2 last:border-0">
                        <div className="flex justify-between gap-3"><span>{item.quantity} × {item.name}</span><strong>{money(Number(item.subtotal))}</strong></div>
                        {Object.entries(item.selectedOptions ?? {}).filter(([, value]) => value).map(([key, value]) => <p key={key} className="text-xs text-muted-foreground">{key}: {value}</p>)}
                      </li>
                    ))}
                  </ul>
                  {order.notes && <p className="rounded-lg bg-muted p-3 text-xs">Observação: {order.notes}</p>}
                </div>
              </div>
            </article>
          ))}
        </section>
      ) : activeSection === "audit" ? (
        <section className="space-y-4">
          <header className="rounded-2xl border bg-card p-5 shadow-sm md:p-7"><h2 className="text-xl font-semibold">Histórico de ações</h2><p className="mt-1 text-sm text-muted-foreground">Alterações de status e exclusões de pedidos. Execute supabase/admin-audit.sql para ativar o registro.</p></header>
          <section className="rounded-2xl border bg-card p-5 shadow-sm md:p-7">
            {auditRows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="pb-2 font-medium">Data</th><th className="pb-2 font-medium">Ação</th><th className="pb-2 font-medium">Pedido</th><th className="pb-2 font-medium">Detalhes</th></tr></thead><tbody>{auditRows.map((row) => <tr key={row.id} className="border-b last:border-0"><td className="py-3 pr-4">{new Date(row.created_at).toLocaleString("pt-BR")}</td><td className="py-3 pr-4 font-medium">{row.action === "status_changed" ? "Status alterado" : row.action === "deleted" ? "Pedido excluído" : row.action}</td><td className="py-3 pr-4">{row.entity_id?.slice(0, 8).toUpperCase() ?? "—"}</td><td className="py-3 text-muted-foreground">{JSON.stringify(row.details)}</td></tr>)}</tbody></table></div> : <p className="text-sm text-muted-foreground">Nenhum registro encontrado.</p>}
          </section>
        </section>
      ) : activeSection === "inventory" ? (
        <section className="space-y-5">
          <header className="rounded-2xl border bg-card p-5 shadow-sm md:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">Controle de estoque</h2>
                <p className="mt-1 text-sm text-muted-foreground">A baixa acontece quando o pedido passa para “Em produção”. Se cancelado antes de concluir, as unidades voltam ao estoque.</p>
              </div>
              <Button variant="outline" onClick={() => void loadDashboard()}>Atualizar</Button>
            </div>
          </header>
          {inventoryError && <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-800">{inventoryError}</p>}
          <section className="rounded-2xl border bg-card p-5 shadow-sm">
            <h3 className="font-semibold">Saídas líquidas por produto</h3>
            <p className="mt-1 text-xs text-muted-foreground">Unidades baixadas ao iniciar a produção, descontando pedidos cancelados.</p>
            {inventorySummary.length ? <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[420px] text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="pb-2 font-medium">Produto</th><th className="pb-2 font-medium">Disponível</th><th className="pb-2 font-medium">Mínimo</th><th className="pb-2 text-right font-medium">Saída líquida</th></tr></thead><tbody>{inventorySummary.map((item) => <tr key={item.product_id} className="border-b last:border-0"><td className="py-3 pr-3 font-medium">{item.product_name}</td><td className="py-3">{item.stock_quantity}</td><td className="py-3">{item.low_stock_threshold}</td><td className="py-3 text-right">{item.net_units_out}</td></tr>)}</tbody></table></div> : <p className="mt-4 text-sm text-muted-foreground">Ative o controle de estoque nos produtos para ver as saídas.</p>}
          </section>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-2xl border bg-card p-5 shadow-sm">
              <h3 className="font-semibold">Produtos para repor ({products.filter((product) => product.track_stock && product.stock_quantity <= product.low_stock_threshold).length})</h3>
              <ul className="mt-4 space-y-3">
                {products.filter((product) => product.track_stock && product.stock_quantity <= product.low_stock_threshold).map((product) => (
                  <li key={product.id} className="flex items-center justify-between gap-3 border-b pb-3 last:border-0">
                    <div><p className="font-medium">{product.name}</p><p className="text-sm text-muted-foreground">{product.stock_quantity} em estoque · mínimo {product.low_stock_threshold}</p></div>
                    <Button size="sm" variant="outline" onClick={() => { setActiveSection("products"); editProduct(product); }}>Ajustar</Button>
                  </li>
                ))}
                {!products.some((product) => product.track_stock && product.stock_quantity <= product.low_stock_threshold) && <li className="text-sm text-muted-foreground">Nenhum produto abaixo do limite.</li>}
              </ul>
            </section>
            <section className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Movimentações recentes</h3><span className="text-xs text-muted-foreground">Últimas 100</span></div>
              {inventoryMovements.length ? <ul className="mt-4 space-y-3">{inventoryMovements.map((movement) => (
                <li key={movement.id} className="flex items-start justify-between gap-3 border-b pb-3 last:border-0">
                  <div><p className="font-medium">{movement.product_name}</p><p className="text-xs text-muted-foreground">{movement.reason === "manual_adjustment" ? "Ajuste manual" : movement.reason === "order_started" ? `Pedido ${movement.order_id?.slice(0, 8).toUpperCase()} · entrou em produção` : `Pedido ${movement.order_id?.slice(0, 8).toUpperCase()} · estoque restaurado`}</p><p className="text-xs text-muted-foreground">{new Date(movement.created_at).toLocaleString("pt-BR")}</p></div>
                  <strong className={movement.quantity_change < 0 ? "text-destructive" : "text-primary"}>{movement.quantity_change > 0 ? "+" : ""}{movement.quantity_change}</strong>
                </li>
              ))}</ul> : <p className="mt-4 text-sm text-muted-foreground">Ainda não há movimentações.</p>}
            </section>
          </div>
        </section>
      ) : (
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
        <section className="lg:col-span-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border bg-card p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Produtos cadastrados</span><Box size={18} className="text-primary" /></div><strong className="mt-2 block text-2xl">{products.length}</strong><p className="text-xs text-muted-foreground">{products.filter((product) => product.is_active).length} publicados</p></div>
          <div className="rounded-2xl border bg-card p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Pedidos aprovados</span><ShoppingCart size={18} className="text-emerald-600" /></div><strong className="mt-2 block text-2xl">{approvedOrders.length}</strong><p className="text-xs text-muted-foreground">{money(approvedRevenue)} recebidos</p></div>
          <div className="rounded-2xl border bg-card p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Lucro estimado</span><TrendingUp size={18} className="text-emerald-600" /></div><strong className="mt-2 block text-2xl text-emerald-700">{money(estimatedProfit)}</strong><p className="text-xs text-muted-foreground">Receita aprovada menos custo cadastrado</p></div>
          <div className="rounded-2xl border bg-card p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Estoque baixo</span><AlertTriangle size={18} className="text-amber-600" /></div><strong className="mt-2 block text-2xl">{lowStockCount}</strong><p className="text-xs text-muted-foreground">Produtos precisam de reposição</p></div>
          <div className="rounded-2xl border bg-card p-5 shadow-sm"><div className="flex items-center justify-between"><span className="text-sm text-muted-foreground">Pedidos recentes</span><TrendingUp size={18} className="text-primary" /></div><strong className="mt-2 block text-2xl">{orders.length}</strong><p className="text-xs text-muted-foreground">Últimos 100 pedidos</p></div>
        </section>
        <section className="rounded-2xl border bg-card p-5 shadow-sm md:p-7">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">{editingId ? "Editar produto" : "Cadastrar produto"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Os campos marcados com * são obrigatórios.</p>
            </div>
            {editingId && <Button variant="outline" onClick={resetProductForm}>Novo produto</Button>}
          </div>
          <form className="space-y-5" onSubmit={saveProduct}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-medium">Nome do produto *
                <Input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value, slug: editingId ? draft.slug : slugify(event.target.value) })} />
              </label>
              <label className="space-y-2 text-sm font-medium">Categoria *
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" required value={draft.categoryId} onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })}>
                  <option value="">Selecione</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
            </div>
            {!categories.length && <p className="text-sm text-amber-700">Crie uma categoria antes de cadastrar produtos.</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-medium">Slug da página
                <Input value={draft.slug} onChange={(event) => setDraft({ ...draft, slug: slugify(event.target.value) })} />
              </label>
              <label className="space-y-2 text-sm font-medium">Selo para lançamento
                <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={draft.badge} onChange={(event) => setDraft({ ...draft, badge: event.target.value })}>
                  <option value="">Sem selo</option>
                  <option value="NOVO">NOVO</option>
                  <option value="LANÇAMENTO">LANÇAMENTO</option>
                  {draft.badge && !["NOVO", "LANÇAMENTO"].includes(draft.badge.toLocaleUpperCase("pt-BR")) && <option value={draft.badge}>{draft.badge} (selo atual)</option>}
                </select>
              </label>
            </div>
            <label className="block space-y-2 text-sm font-medium">Descrição curta *
              <Input required maxLength={240} value={draft.shortDescription} onChange={(event) => setDraft({ ...draft, shortDescription: event.target.value })} />
            </label>
            <label className="block space-y-2 text-sm font-medium">Descrição completa *
              <Textarea required rows={5} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-medium">Preço (R$) *
                <Input type="number" min="0" step="0.01" required value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} />
              </label>
              <label className="space-y-2 text-sm font-medium">Custo estimado (R$)
                <Input type="number" min="0" step="0.01" value={draft.costPrice} onChange={(event) => setDraft({ ...draft, costPrice: event.target.value })} />
                <span className="block text-xs font-normal text-muted-foreground">Usado apenas no cálculo de lucro do painel.</span>
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border p-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={draft.promotionActive} onChange={(event) => setDraft({ ...draft, promotionActive: event.target.checked })} />
                  Ativar promoção e exibir no carrossel
                </label>
                {draft.promotionActive && <label className="block space-y-2 text-sm font-medium">Preço anterior / de (R$)
                  <Input type="number" min={String(Number(draft.price || 0) + 0.01)} step="0.01" required value={draft.compareAtPrice} onChange={(event) => setDraft({ ...draft, compareAtPrice: event.target.value })} />
                  <span className="block text-xs font-normal text-muted-foreground">Esse preço deve ser maior que o preço atual.</span>
                </label>}
                {!draft.promotionActive && <p className="text-xs text-muted-foreground">Desative para encerrar a promoção e remover o preço anterior.</p>}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="space-y-2 text-sm font-medium">Material
                <Input value={draft.material} onChange={(event) => setDraft({ ...draft, material: event.target.value })} />
              </label>
              <label className="space-y-2 text-sm font-medium">Dimensões
                <Input value={draft.dimensions} onChange={(event) => setDraft({ ...draft, dimensions: event.target.value })} />
              </label>
              <label className="space-y-2 text-sm font-medium">Prazo de produção
                <Input value={draft.productionTime} onChange={(event) => setDraft({ ...draft, productionTime: event.target.value })} />
              </label>
            </div>
            <div className="space-y-3 rounded-xl border p-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={draft.trackStock} onChange={(event) => setDraft({ ...draft, trackStock: event.target.checked })} />
                Controlar estoque deste produto
              </label>
              {draft.trackStock ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-2 text-sm font-medium">Quantidade atual
                    <Input type="number" min="0" step="1" required value={draft.stockQuantity} onChange={(event) => setDraft({ ...draft, stockQuantity: event.target.value })} />
                  </label>
                  <label className="space-y-2 text-sm font-medium">Avisar quando chegar a
                    <Input type="number" min="0" step="1" required value={draft.lowStockThreshold} onChange={(event) => setDraft({ ...draft, lowStockThreshold: event.target.value })} />
                  </label>
                </div>
              ) : <p className="text-xs text-muted-foreground">Ative para registrar entradas, saídas e alerta de poucas unidades.</p>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-medium">Características <span className="font-normal text-muted-foreground">(uma por linha)</span>
                <Textarea rows={3} value={draft.features} onChange={(event) => setDraft({ ...draft, features: event.target.value })} />
              </label>
              <label className="space-y-2 text-sm font-medium">Palavras-chave <span className="font-normal text-muted-foreground">(separe por vírgula)</span>
                <Textarea rows={3} value={draft.keywords} onChange={(event) => setDraft({ ...draft, keywords: event.target.value })} />
              </label>
            </div>
            <label className="block space-y-2 text-sm font-medium">Observações
              <Textarea rows={2} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </label>
            <label className="block space-y-2 text-sm font-medium">Fotos do produto
              <span className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                <ImagePlus size={18} /> JPG, PNG ou WebP; até 5 MB por foto e 10 por produto.
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []))} />
              </span>
              {files.length > 0 && <span className="block text-xs text-muted-foreground">{files.map((file) => file.name).join(" · ")}</span>}
            </label>

            <div className="rounded-xl border p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div><h3 className="font-medium">Variações e cores</h3><p className="text-xs text-muted-foreground">Cada variação pode ter preço e link próprio da Shopee.</p></div>
                <Button type="button" variant="outline" size="sm" onClick={() => setVariantDrafts([...variantDrafts, { name: "", color: "", price: draft.price, compareAtPrice: "", shopeeId: "", shopeeUrl: "", stockQuantity: "0" }])}><Plus size={15} /> Adicionar</Button>
              </div>
              <div className="space-y-3">
                {variantDrafts.map((variant, index) => (
                  <div className="grid gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-2" key={`${index}-${variant.name}`}>
                    <Input placeholder="Nome da variação (ex.: 10 cm)" value={variant.name} onChange={(event) => setVariantDrafts(variantDrafts.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} />
                    <Input placeholder="Cor (ex.: Azul)" value={variant.color} onChange={(event) => setVariantDrafts(variantDrafts.map((item, i) => i === index ? { ...item, color: event.target.value } : item))} />
                    <Input type="number" min="0" step="0.01" placeholder="Preço" value={variant.price} onChange={(event) => setVariantDrafts(variantDrafts.map((item, i) => i === index ? { ...item, price: event.target.value } : item))} />
                    <Input type="number" min="0" step="0.01" placeholder="Preço anterior (opcional)" value={variant.compareAtPrice} onChange={(event) => setVariantDrafts(variantDrafts.map((item, i) => i === index ? { ...item, compareAtPrice: event.target.value } : item))} />
                    <Input type="number" min="0" step="1" placeholder="Estoque desta variação" value={variant.stockQuantity} onChange={(event) => setVariantDrafts(variantDrafts.map((item, i) => i === index ? { ...item, stockQuantity: event.target.value } : item))} />
                    <Input placeholder="ID da Shopee (opcional)" value={variant.shopeeId} onChange={(event) => setVariantDrafts(variantDrafts.map((item, i) => i === index ? { ...item, shopeeId: event.target.value } : item))} />
                    <Input className="sm:col-span-2" placeholder="Link da Shopee desta variação" value={variant.shopeeUrl} onChange={(event) => setVariantDrafts(variantDrafts.map((item, i) => i === index ? { ...item, shopeeUrl: event.target.value } : item))} />
                    <Button className="justify-self-end" type="button" size="icon" variant="ghost" aria-label="Remover variação" onClick={() => setVariantDrafts(variantDrafts.filter((_, i) => i !== index))}><Trash2 size={16} /></Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div><h3 className="font-medium">Personalizações</h3><p className="text-xs text-muted-foreground">Campos exibidos ao cliente na página do produto.</p></div>
                <Button type="button" variant="outline" size="sm" onClick={() => setOptionDrafts([...optionDrafts, { key: "", label: "", type: "text", values: "", required: false }])}><Plus size={15} /> Adicionar</Button>
              </div>
              <div className="space-y-3">
                {optionDrafts.map((option, index) => (
                  <div className="grid gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-2" key={`${index}-${option.key}`}>
                    <Input placeholder="Identificador (ex.: cor)" value={option.key} onChange={(event) => setOptionDrafts(optionDrafts.map((item, i) => i === index ? { ...item, key: event.target.value } : item))} />
                    <Input placeholder="Rótulo (ex.: Escolha uma cor)" value={option.label} onChange={(event) => setOptionDrafts(optionDrafts.map((item, i) => i === index ? { ...item, label: event.target.value } : item))} />
                    <select className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={option.type} onChange={(event) => setOptionDrafts(optionDrafts.map((item, i) => i === index ? { ...item, type: event.target.value as OptionDraft["type"] } : item))}>
                      <option value="text">Texto</option><option value="select">Lista de opções</option><option value="textarea">Texto longo</option>
                    </select>
                    {option.type === "select" && <Input placeholder="Opções separadas por vírgula" value={option.values} onChange={(event) => setOptionDrafts(optionDrafts.map((item, i) => i === index ? { ...item, values: event.target.value } : item))} />}
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={option.required} onChange={(event) => setOptionDrafts(optionDrafts.map((item, i) => i === index ? { ...item, required: event.target.checked } : item))} /> Obrigatório</label>
                    <Button className="justify-self-end" type="button" size="icon" variant="ghost" aria-label="Remover personalização" onClick={() => setOptionDrafts(optionDrafts.filter((_, i) => i !== index))}><Trash2 size={16} /></Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} /> Publicar no catálogo</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={draft.featured} onChange={(event) => setDraft({ ...draft, featured: event.target.checked })} /> Marcar como destaque</label>
            </div>
            <Button type="submit" disabled={busy || loadingOptions || !categories.length}><Save size={16} /> {busy ? "Salvando…" : loadingOptions ? "Carregando personalizações…" : editingId ? "Salvar alterações" : "Cadastrar produto"}</Button>
          </form>
        </section>

        <aside className="space-y-6">
          <section className="rounded-2xl border bg-card p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Categorias</h2>
            <form className="mt-4 flex gap-2" onSubmit={addCategory}>
              <Input required placeholder="Nova categoria" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} />
              <Button type="submit" size="icon" disabled={busy} aria-label="Criar categoria"><Plus /></Button>
            </form>
            <ul className="mt-4 space-y-2 text-sm">
              {categories.map((category) => <li className="flex justify-between gap-2 border-b pb-2" key={category.id}><span>{category.name}</span><span className="text-muted-foreground">{products.filter((product) => product.category_id === category.id).length}</span></li>)}
            </ul>
          </section>
          <section className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Produtos</h2><span className="text-sm text-muted-foreground">{visibleProducts.length} de {products.length}</span></div>
            <div className="mb-4 space-y-2"><label className="relative block"><Search size={16} className="absolute left-3 top-3 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar produto" value={productQuery} onChange={(event) => setProductQuery(event.target.value)} /></label><select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={productVisibility} onChange={(event) => setProductVisibility(event.target.value as typeof productVisibility)}><option value="all">Todos os produtos</option><option value="published">Publicados</option><option value="draft">Rascunhos</option></select></div>
            {visibleProducts.length ? <ul className="max-h-[620px] space-y-3 overflow-y-auto pr-1">{visibleProducts.map((product) => <li key={product.id} className="flex items-start justify-between gap-3 border-b pb-3"><div className="min-w-0"><p className="truncate font-medium">{product.name}</p><p className="text-xs text-muted-foreground">R$ {Number(product.price).toFixed(2)} · {product.is_active ? "Publicado" : "Rascunho"}{product.track_stock ? ` · estoque ${product.stock_quantity}` : ""}</p></div><div className="flex shrink-0 gap-1"><Button size="sm" variant="outline" onClick={() => editProduct(product)}>Editar</Button><Button size="sm" variant="ghost" onClick={() => void toggleProduct(product)}>{product.is_active ? "Ocultar" : "Publicar"}</Button><Button size="icon" variant="ghost" className="text-destructive" aria-label={`Excluir ${product.name}`} title="Excluir produto" onClick={() => void deleteProduct(product)}><Trash2 size={15} /></Button></div></li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum produto encontrado.</p>}
          </section>
        </aside>
      </div>
      )}
    </main>
  );
}
