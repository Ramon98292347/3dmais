import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  LoaderCircle,
  PackageCheck,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { useCart } from "../cart/CartProvider";
import { variantLabel } from "../cart/cartLogic";
import type { CustomerData } from "../catalog/types";
import { money } from "../catalog/catalogService";
import {
  createOrderPayload,
  createMercadoPagoPreference,
  calculateShippingQuote,
  checkoutService,
  composeOrderNotes,
  lookupPostalCode,
  validateCustomer,
  type ShippingQuote,
} from "./checkoutService";
import { readCustomerProfile, saveCustomerProfile } from "./customerProfile";
const states = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
];
export function CheckoutForm({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const cart = useCart();
  const sendOrder = useServerFn(checkoutService.submitOrder);
  const createPreference = useServerFn(createMercadoPagoPreference);
  const quoteShipping = useServerFn(calculateShippingQuote);
  const [customer, setCustomer] = useState<CustomerData>({
    name: "",
    whatsapp: "",
    city: "",
    state: "",
    cep: "",
    address: "",
    number: "",
    complement: "",
  });
  const [notes, setNotes] = useState("");
  const [plateName, setPlateName] = useState("");
  const [dedication, setDedication] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<"form" | "review" | "success">("form");
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [lastOrderId, setLastOrderId] = useState("");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [postalLookup, setPostalLookup] = useState<
    "idle" | "loading" | "success" | "not-found" | "failed"
  >("idle");
  const [profileFound, setProfileFound] = useState(false);
  const [shippingOptions, setShippingOptions] = useState<ShippingQuote[]>([]);
  const [shippingQuote, setShippingQuote] = useState<ShippingQuote | null>(null);
  const [shippingBusy, setShippingBusy] = useState(false);
  const [shippingError, setShippingError] = useState("");
  useEffect(() => {
    const digits = customer.whatsapp.replace(/\D/g, "");
    setProfileFound(false);
    if (digits.length < 10 || digits.length > 13) return;

    const timeout = window.setTimeout(() => {
      let profile;
      try {
        profile = readCustomerProfile(digits, window.localStorage);
      } catch {
        return;
      }
      if (!profile) return;
      setCustomer((current) => ({ ...profile, whatsapp: current.whatsapp }));
      setErrors((current) => ({ ...current, name: "", city: "", state: "", cep: "" }));
      setProfileFound(true);
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [customer.whatsapp]);
  useEffect(() => {
    const digits = customer.cep.replace(/\D/g, "");
    if (digits.length !== 8) {
      setPostalLookup("idle");
      return;
    }

    const controller = new AbortController();
    setPostalLookup("loading");
    lookupPostalCode(digits, controller.signal)
      .then((address) => {
        setCustomer((current) => ({
          ...current,
          address: address.address || current.address,
          city: address.city,
          state: address.state,
        }));
        setErrors((current) => ({ ...current, city: "", state: "" }));
        setPostalLookup("success");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPostalLookup(
          error instanceof Error && error.message === "postal_code_not_found"
            ? "not-found"
            : "failed",
        );
      });

    return () => controller.abort();
  }, [customer.cep]);
  const change = (key: keyof CustomerData, value: string) => {
    setOrderId(null);
    const normalizedValue =
      key === "cep"
        ? value
            .replace(/\D/g, "")
            .slice(0, 8)
            .replace(/^(\d{5})(\d)/, "$1-$2")
        : value;
    setCustomer((prev) => ({ ...prev, [key]: normalizedValue }));
    setErrors((prev) => ({ ...prev, [key]: "" }));
    if (key === "cep") {
      setShippingOptions([]);
      setShippingQuote(null);
      setShippingError("");
    }
  };
  const review = (e: FormEvent) => {
    e.preventDefault();
    const found = validateCustomer(customer);
    setErrors(found);
    if (!Object.keys(found).length) { setStage("review"); if (customer.cep.replace(/\D/g, "").length === 8 && !shippingOptions.length) void loadShippingQuote(); }
  };
  const loadShippingQuote = async () => {
    setShippingBusy(true); setShippingError("");
    try {
      const result = await quoteShipping({ data: { cep: customer.cep.replace(/\D/g, ""), subtotal: cart.subtotal, quantity: cart.items.reduce((sum, item) => sum + item.quantity, 0) } });
      if (result.success) {
        setShippingOptions(result.options);
        setShippingQuote(result.options[0] ?? null);
      }
      else setShippingError(result.error === "shipping_not_configured" ? "O frete será confirmado pelo atendimento." : "Não foi possível calcular o frete agora.");
    } catch { setShippingError("Não foi possível calcular o frete agora."); }
    finally { setShippingBusy(false); }
  };
  const submit = async () => {
    if (!shippingQuote) {
      setSubmitError("Escolha uma modalidade de frete antes de continuar.");
      return;
    }
    setBusy(true);
    setSubmitError("");
    try {
      const payload = createOrderPayload(
        customer,
        cart.items,
        composeOrderNotes(notes, plateName, dedication),
        orderId ?? undefined,
        shippingQuote,
      );
      setOrderId(payload.orderId);
      const payment = await createPreference({ data: payload });
      if (!payment.success) {
        setSubmitError(
          payment.error === "payment_not_configured"
            ? "O pagamento ainda não foi configurado no servidor."
            : "Não foi possível abrir o pagamento. Tente novamente.",
        );
        return;
      }
      const result = await sendOrder({ data: payload });
      if (!result.success) {
        setSubmitError(
          result.error === "history_unavailable"
            ? "O histórico ainda não foi configurado. Execute supabase/orders.sql no SQL Editor do Supabase e tente novamente."
            : "O pedido ficou salvo no histórico, mas não conseguimos avisar o atendimento pelo webhook. Tente novamente.",
        );
        return;
      }
      try {
        saveCustomerProfile(customer, window.localStorage);
      } catch {
        // The order can still complete when browser storage is unavailable.
      }
      setLastOrderId(payload.orderId);
      window.location.assign(payment.initPoint);
    } catch {
      setSubmitError("Não foi possível enviar o pedido. Confira sua conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  };
  if (stage === "success")
    return (
      <div className="order-success">
        <div className="success-icon">
          <CircleCheck size={48} />
        </div>
        <span className="section-eyebrow">PEDIDO RECEBIDO</span>
        <h2>
          Sua ideia está
          <br />
          um passo mais perto.
        </h2>
        <p>
          Seu pedido foi enviado para atendimento. A loja poderá entrar em contato pelo WhatsApp
          informado.
        </p>
        <p className="text-xs text-muted-foreground">Código do pedido: {lastOrderId}</p>
        <Button size="lg" onClick={onClose}>
          Continuar explorando <ArrowRight />
        </Button>
      </div>
    );
  return (
    <>
      <div className="checkout-steps">
        <span className="active">
          <span>{stage === "review" ? <Check size={12} /> : "1"}</span> Seus dados
        </span>
        <i />
        <span className={stage === "review" ? "active" : ""}>
          <span>2</span> Revisão
        </span>
      </div>
      <div className="drawer-body">
        <Button
          variant="link"
          className="checkout-back"
          onClick={stage === "form" ? onBack : () => setStage("form")}
        >
          <ArrowLeft />
          {stage === "form" ? "Voltar ao carrinho" : "Editar meus dados"}
        </Button>
        {stage === "form" ? (
          <form id="checkout-form" onSubmit={review} noValidate>
            <h3>Vamos conhecer você</h3>
            <p className="checkout-subtitle">Preencha os dados para preparar seu pedido.</p>
            <div className="form-grid">
              {(
                [
                  ["whatsapp", "WhatsApp", true],
                  ["name", "Nome completo", true],
                  ["cep", "CEP", false],
                  ["city", "Cidade", true],
                  ["state", "Estado", true],
                  ["address", "Endereço", false],
                  ["number", "Número", false],
                  ["complement", "Complemento", false],
                ] as const
              ).map(([key, label, required]) => (
                <label
                  className={`field ${key === "name" || key === "address" ? "field-wide" : ""}`}
                  key={key}
                >
                  {label}
                  {required && " *"}
                  {key === "state" ? (
                    <select
                      aria-invalid={!!errors[key]}
                      aria-describedby={errors[key] ? `${key}-error` : undefined}
                      value={customer[key]}
                      onChange={(e) => change(key, e.target.value)}
                    >
                      <option value="">Selecione</option>
                      {states.map((state) => (
                        <option key={state}>{state}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={key === "whatsapp" ? "tel" : "text"}
                      inputMode={key === "cep" ? "numeric" : undefined}
                      autoComplete={
                        key === "name"
                          ? "name"
                          : key === "whatsapp"
                            ? "tel"
                            : key === "cep"
                              ? "postal-code"
                              : key === "city"
                                ? "address-level2"
                                : key === "address"
                                  ? "street-address"
                                  : "off"
                      }
                      placeholder={
                        key === "whatsapp"
                          ? "(00) 00000-0000"
                          : key === "cep"
                            ? "00000-000"
                            : undefined
                      }
                      value={customer[key]}
                      maxLength={key === "whatsapp" ? 20 : key === "cep" ? 10 : 150}
                      aria-invalid={!!errors[key]}
                      aria-describedby={errors[key] ? `${key}-error` : undefined}
                      onChange={(e) => change(key, e.target.value)}
                    />
                  )}{" "}
                  {errors[key] && (
                    <span className="field-error" id={`${key}-error`} role="alert">
                      {errors[key]}
                    </span>
                  )}
                  {key === "cep" && postalLookup !== "idle" && (
                    <span className="field-hint" role="status" aria-live="polite">
                      {postalLookup === "loading" && "Buscando endereço..."}
                      {postalLookup === "success" &&
                        "Endereço preenchido pelo CEP. Confira os dados."}
                      {postalLookup === "not-found" &&
                        "CEP não encontrado. Confira ou preencha o endereço manualmente."}
                      {postalLookup === "failed" &&
                        "Não foi possível buscar o CEP. Preencha o endereço manualmente."}
                    </span>
                  )}
                  {key === "whatsapp" && profileFound && (
                    <span className="field-hint" role="status">
                      Encontramos seus dados neste aparelho e preenchemos o formulário. Confira
                      antes de continuar.
                    </span>
                  )}
                </label>
              ))}
              <label className="field field-wide">
                Nome para a placa <span className="field-optional">(opcional)</span>
                <input
                  type="text"
                  maxLength={120}
                  value={plateName}
                  onChange={(e) => {
                    setOrderId(null);
                    setPlateName(e.target.value);
                  }}
                  placeholder="Nome que será gravado na placa"
                />
              </label>
              <label className="field field-wide">
                Dedicatória <span className="field-optional">(opcional)</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={dedication}
                  onChange={(e) => {
                    setOrderId(null);
                    setDedication(e.target.value);
                  }}
                  placeholder="Escreva a dedicatória para o presente"
                />
              </label>
              <label className="field field-wide">
                Observação do pedido
                <textarea
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => {
                    setOrderId(null);
                    setNotes(e.target.value);
                  }}
                  placeholder="Há algo mais que precisamos saber?"
                />
              </label>
            </div>
          </form>
        ) : (
          <>
            <h3>Confira seu pedido</h3>
            <div className="customer-review">
              <strong>{customer.name}</strong>
              <span>{customer.whatsapp}</span>
              <span>
                {customer.city} — {customer.state}
              </span>
              {customer.address && (
                <span>
                  {customer.address}, {customer.number} {customer.complement}
                </span>
              )}
              {customer.cep && <span>CEP {customer.cep}</span>}
            </div>
            <h4 className="summary-title">Resumo do pedido</h4>
            <div className="order-summary">
              {cart.items.map((item) => (
                <div key={item.key}>
                  <div>
                    <strong>{item.product.name}</strong>
                    {item.variantId && <small>Variação: {variantLabel(item)}</small>}
                    <small>
                      {item.quantity} × {money(item.product.price)}
                    </small>
                    {Object.entries(item.selectedOptions)
                      .filter(([, v]) => v)
                      .map(([k, v]) => (
                        <small key={k}>
                          {item.product.options.find((o) => o.id === k)?.label}: {v}
                        </small>
                      ))}
                  </div>
                  <strong>{money(item.product.price * item.quantity)}</strong>
                </div>
              ))}
              {shippingQuote && <div className="order-summary-shipping"><div><strong>Frete — {shippingQuote.name}</strong><small>{shippingQuote.deliveryTime ? `Entrega em até ${shippingQuote.deliveryTime} dias úteis` : "Modalidade selecionada"}</small></div><strong>{money(shippingQuote.price)}</strong></div>}
            </div>
            {(plateName || dedication || notes) && (
              <p className="order-notes whitespace-pre-line">
                {composeOrderNotes(notes, plateName, dedication)}
              </p>
            )}
          </>
        )}
        <div className="shipping-note">
          <PackageCheck />
          <div className="shipping-content"><p>{shippingBusy ? "Calculando frete…" : shippingQuote ? "Escolha a modalidade de frete:" : "O frete será calculado pelo CEP informado."}</p>{shippingError && <small>{shippingError}</small>}{shippingOptions.length > 0 && <div className="shipping-options">{shippingOptions.map((option) => <label className={`shipping-option ${shippingQuote?.id === option.id ? "selected" : ""}`} key={option.id}><input type="radio" name="shipping-option" checked={shippingQuote?.id === option.id} onChange={() => setShippingQuote(option)} /><span><strong>{option.name}</strong><small>{option.deliveryTime ? `Até ${option.deliveryTime} dias úteis` : "Prazo a confirmar"}</small></span><b>{money(option.price)}</b></label>)}</div>}{!shippingOptions.length && !shippingBusy && customer.cep.replace(/\D/g, "").length === 8 && <button type="button" className="font-semibold text-primary" onClick={() => void loadShippingQuote()}>Calcular agora</button>}</div>
        </div>
        {submitError && (
          <p role="alert" className="field-error">
            {submitError}
          </p>
        )}
      </div>
      <div className="drawer-bottom">
        <div className="cart-subtotal">
          <div>
            <span>Produtos</span>
            <strong>{money(cart.subtotal)}</strong>
          </div>
          {shippingQuote && (
            <div>
              <span>Frete ({shippingQuote.name})</span>
              <strong>{money(shippingQuote.price)}</strong>
            </div>
          )}
          <div className="cart-total-line">
            <span>Total da compra</span>
            <strong>{money(cart.subtotal + (shippingQuote?.price ?? 0))}</strong>
          </div>
        </div>
        {stage === "form" ? (
          <Button size="lg" type="submit" form="checkout-form">
            Revisar pedido <ArrowRight />
          </Button>
        ) : (
          <Button size="lg" disabled={busy} onClick={submit}>
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" />
                Abrindo pagamento...
              </>
            ) : (
              <>
                Pagar com Mercado Pago <ArrowRight />
              </>
            )}
          </Button>
        )}
        <p className="checkout-disclaimer">
          Você será direcionado ao Mercado Pago para concluir com Pix, cartão ou boleto.
        </p>
      </div>
    </>
  );
}
