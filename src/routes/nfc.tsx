import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight, KeyRound, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/nfc")({
  head: () => ({ meta: [{ title: "Acessar surpresa | RF Tecnologia" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: NfcEntryPage,
});

function NfcEntryPage() {
  const navigate = useNavigate(); const [codigo, setCodigo] = useState(""); const [error, setError] = useState("");
  function submit(event: React.FormEvent) { event.preventDefault(); const value = codigo.trim().toUpperCase(); if (value.length < 6) { setError("Digite um código válido."); return; } void navigate({ to: "/p/$codigo", params: { codigo: value } }); }
  return <main className="nfc-entry-page"><section className="nfc-entry-card"><div className="nfc-entry-brand"><Sparkles size={17} /> RF Tecnologia</div><span className="nfc-icon-bubble"><KeyRound size={20} /></span><p className="nfc-eyebrow">Porta-caneta personalizado</p><h1>Acesse sua surpresa</h1><p>Digite o código que veio com a sua peça para abrir a página especial.</p><form onSubmit={submit}><Input autoFocus value={codigo} onChange={(event) => { setCodigo(event.target.value.toUpperCase()); setError(""); }} placeholder="Ex.: RF7K2M9Q" aria-label="Código da página" /><Button type="submit">Abrir surpresa <ArrowRight size={16} /></Button></form>{error && <small className="nfc-error">{error}</small>}</section></main>;
}
