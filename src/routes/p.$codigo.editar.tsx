import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Eye, Image, KeyRound, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addNfcMedia, createNfcMediaUpload, updateNfcPage, validateNfcEditor, type NfcPage } from "@/features/nfc/nfc.functions";

export const Route = createFileRoute("/p/$codigo/editar")({
  head: () => ({ meta: [{ title: "Editar surpresa | RF Tecnologia" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: EditNfcPage,
});

function EditNfcPage() {
  const { codigo } = Route.useParams();
  const [codigoEdicao, setCodigoEdicao] = useState("");
  const [page, setPage] = useState<NfcPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  async function unlock(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { const result = await validateNfcEditor({ data: { codigo, codigoEdicao } }); if (!result) setError("Código de edição inválido."); else setPage(result); }
    catch { setError("Não foi possível validar o código."); } finally { setBusy(false); }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!page) return; setBusy(true); setError(""); setFeedback("");
    const form = new FormData(event.currentTarget);
    try {
      const upload = async (entry: FormDataEntryValue | null) => {
        if (!(entry instanceof File) || entry.size === 0) return null;
        const signed = await createNfcMediaUpload({ data: { codigo, codigoEdicao, fileName: entry.name, contentType: entry.type as "image/jpeg" | "image/png" | "image/webp" | "video/mp4" | "video/webm" | "video/quicktime", size: entry.size } });
        const response = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": entry.type }, body: entry });
        if (!response.ok) throw new Error("Falha ao enviar mídia para o S3.");
        return signed.publicUrl;
      };
      const fotoFiles = form.getAll("fotoArquivos").filter((entry): entry is File => entry instanceof File && entry.size > 0);
      const videoFile = form.get("videoArquivo");
      const fotoUrls = await Promise.all(fotoFiles.map(async (file, index) => { const url = await upload(file); if (url) await addNfcMedia({ data: { codigo, codigoEdicao, tipo: "foto", url, tamanho: file.size, ordem: index } }); return url; }));
      const videoUrl = await upload(videoFile);
      if (videoUrl && videoFile instanceof File) await addNfcMedia({ data: { codigo, codigoEdicao, tipo: "video", url: videoUrl, tamanho: videoFile.size, ordem: 0 } });
      const fotoUrl = fotoUrls.find(Boolean) ?? null;
      const saved = await updateNfcPage({ data: { codigo, codigoEdicao, nome: String(form.get("nome") ?? ""), mensagem: String(form.get("mensagem") ?? ""), fotoCapaUrl: fotoUrl ?? page.foto_capa_url ?? "", videoUrl: videoUrl ?? page.video_url ?? "", status: form.get("publicar") === "on" ? "ativo" : "rascunho" } });
      if (!saved) setError("O código expirou ou a página foi bloqueada."); else setFeedback("Página salva com sucesso.");
    } catch { setError("Não foi possível salvar agora."); } finally { setBusy(false); }
  }

  return <main className="nfc-editor-page"><div className="nfc-editor-shell"><Link className="nfc-editor-brand" to="/catalogo"><Sparkles size={17} /> RF Tecnologia</Link><div className="nfc-editor-card"><div className="nfc-editor-heading"><span className="nfc-icon-bubble"><KeyRound size={20} /></span><div><p className="nfc-eyebrow">Página personalizada</p><h1>Edite sua surpresa</h1><p>Atualize a mensagem que será exibida quando alguém encostar o celular na peça.</p></div></div>{!page ? <form onSubmit={unlock} className="nfc-form"><label>Código de edição<Input autoFocus required value={codigoEdicao} onChange={(event) => setCodigoEdicao(event.target.value.toUpperCase())} placeholder="Digite o código recebido" /></label><p className="nfc-help">Use o código de edição de 12 caracteres. Ele é diferente do código público da URL.</p><Button type="submit" disabled={busy}>{busy ? "Validando…" : "Continuar"}</Button></form> : <form onSubmit={save} className="nfc-form"><label>Nome da surpresa<Input name="nome" required defaultValue={page.nome_exibicao} /></label><label>Mensagem<Textarea name="mensagem" rows={6} defaultValue={page.mensagem} placeholder="Escreva uma mensagem especial…" /></label>{page.medias.length > 0 && <div className="nfc-existing-media"><strong>Arquivos já salvos ({page.medias.length})</strong><div>{page.medias.map((media) => media.tipo === "foto" ? <img key={`${media.url_s3}-${media.ordem}`} src={media.url_s3} alt="Arquivo já salvo" /> : <video key={`${media.url_s3}-${media.ordem}`} src={media.url_s3} controls />)}</div></div>}<label>Fotos da surpresa <span className="font-normal text-muted-foreground">(selecione várias, até 10 MB cada)</span><Input name="fotoArquivos" type="file" accept="image/jpeg,image/png,image/webp" multiple /></label><label>Vídeo curto <span className="font-normal text-muted-foreground">(MP4, WebM ou MOV até 50 MB)</span><Input name="videoArquivo" type="file" accept="video/mp4,video/webm,video/quicktime" /></label><label className="nfc-publish-toggle"><input name="publicar" type="checkbox" defaultChecked={page.status === "ativo"} /> Publicar página</label><div className="nfc-form-actions"><Button type="submit" disabled={busy}><Save size={16} /> {busy ? "Enviando e salvando…" : "Salvar página"}</Button><Link className="nfc-preview-link" to="/p/$codigo" params={{ codigo }}><Eye size={16} /> Ver página</Link></div><p className="nfc-help"><Image size={14} /> Fotos e vídeos vão para o S3. A página pública troca as fotos automaticamente a cada 10 segundos.</p></form>}{error && <p className="nfc-error">{error}</p>}{feedback && <p className="nfc-success"><CheckCircle2 size={15} /> {feedback}</p>}</div></div></main>;
}
