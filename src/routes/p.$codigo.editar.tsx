import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2, Eye, Image, KeyRound, LockKeyhole, Pencil, Save, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addNfcMedia, changeNfcEditCode, createNfcMediaUpload, deleteNfcMedia, updateNfcPage, validateNfcEditor, type NfcPage } from "@/features/nfc/nfc.functions";

export const Route = createFileRoute("/p/$codigo/editar")({
  head: () => ({ meta: [{ title: "Editar surpresa | RF Tecnologia" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: EditNfcPage,
});

const imageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
const videoTypes = ["video/mp4", "video/webm", "video/quicktime"] as const;

function EditNfcPage() {
  const { codigo } = Route.useParams();
  const [codigoEdicao, setCodigoEdicao] = useState("");
  const [page, setPage] = useState<NfcPage | null>(null);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [published, setPublished] = useState(true);
  const [mediaPrivate, setMediaPrivate] = useState(false);
  const [mediaPassword, setMediaPassword] = useState("");
  const [newCode, setNewCode] = useState("");
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [replacementFiles, setReplacementFiles] = useState<Record<string, File>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const uploadRequest = useRef<XMLHttpRequest | null>(null);

  async function loadPage() {
    const result = await validateNfcEditor({ data: { codigo, codigoEdicao } });
    if (!result) throw new Error("Código de edição inválido ou página bloqueada.");
    setPage(result); setName(result.nome_exibicao); setMessage(result.mensagem); setPublished(result.status === "ativo"); setMediaPrivate(result.midia_privada);
  }
  async function unlock(event: React.FormEvent) { event.preventDefault(); setBusy(true); setError(""); try { await loadPage(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível validar o código."); } finally { setBusy(false); } }
  async function optimizeImage(file: File) {
    if (!file.type.startsWith("image/") || file.size < 1_500_000) return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.84));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, ".webp"), { type: "image/webp" }) : file;
  }
  async function upload(originalFile: File) {
    const file = await optimizeImage(originalFile);
    const contentType = file.type as typeof imageTypes[number] | typeof videoTypes[number];
    const signed = await createNfcMediaUpload({ data: { codigo, codigoEdicao, fileName: file.name, contentType, size: file.size } });
    await new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest();
      uploadRequest.current = request;
      request.open("PUT", signed.uploadUrl);
      request.setRequestHeader("Content-Type", file.type);
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 100));
      };
      request.onload = () => request.status >= 200 && request.status < 300
        ? resolve()
        : reject(new Error("Falha ao enviar a mídia para o armazenamento."));
      request.onerror = () => reject(new Error("Falha de conexão durante o upload."));
      request.onabort = () => reject(new Error("Upload cancelado."));
      request.send(file);
    }).finally(() => { uploadRequest.current = null; });
    return signed.publicUrl;
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!page) return; setBusy(true); setError(""); setFeedback("");
    const form = new FormData(event.currentTarget);
    const photoFiles = form.getAll("fotoArquivos").filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const videoEntry = form.get("videoArquivo"); const videoFile = videoEntry instanceof File && videoEntry.size > 0 ? videoEntry : null;
    const currentPhotos = page.medias.filter((media) => media.tipo === "foto").length;
    const currentVideos = page.medias.filter((media) => media.tipo === "video").length;
    if (currentPhotos + photoFiles.length > 5) { setError(`Você já tem ${currentPhotos} foto(s). O limite é de 5.`); setBusy(false); return; }
    if (currentVideos + (videoFile ? 1 : 0) > 1) { setError("A página pode ter somente 1 vídeo. Exclua o vídeo atual antes de enviar outro."); setBusy(false); return; }
    try {
      for (const media of page.medias) {
        const replacement = media.id ? replacementFiles[media.id] : undefined;
        if (!replacement || !media.id) continue;
        await deleteNfcMedia({ data: { codigo, codigoEdicao, mediaId: media.id } });
        const url = await upload(replacement);
        if (!await addNfcMedia({ data: { codigo, codigoEdicao, tipo: media.tipo, url, tamanho: replacement.size, ordem: media.ordem } })) throw new Error("Não foi possível substituir a mídia.");
      }
      const photoUrls: string[] = [];
      for (const [index, file] of photoFiles.entries()) { const url = await upload(file); photoUrls.push(url); if (!await addNfcMedia({ data: { codigo, codigoEdicao, tipo: "foto", url, tamanho: file.size, ordem: currentPhotos + index } })) throw new Error("Não foi possível registrar uma das fotos."); }
      let videoUrl = page.video_url ?? "";
      if (videoFile) { videoUrl = await upload(videoFile); if (!await addNfcMedia({ data: { codigo, codigoEdicao, tipo: "video", url: videoUrl, tamanho: videoFile.size, ordem: 0 } })) throw new Error("Não foi possível registrar o vídeo."); }
      if (mediaPrivate && mediaPassword.trim().length > 0 && mediaPassword.trim().length < 6) throw new Error("A senha da mídia precisa ter pelo menos 6 caracteres.");
      if (!await updateNfcPage({ data: { codigo, codigoEdicao, nome: name, mensagem: message, fotoCapaUrl: photoUrls[0] ?? page.foto_capa_url ?? "", videoUrl, status: published ? "ativo" : "rascunho", midiaPrivada: mediaPrivate, midiaSenha: mediaPassword } })) throw new Error("O código expirou ou a página foi bloqueada.");
      await loadPage(); setReplacementFiles({}); setFeedback("Página salva com sucesso.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível salvar agora."); } finally { setBusy(false); }
  }
  async function removeMedia(media: NfcPage["medias"][number]) {
    if (!media.id || !window.confirm("Excluir este arquivo da página?")) return;
    setBusy(true); setError(""); setFeedback("");
    try { if (!await deleteNfcMedia({ data: { codigo, codigoEdicao, mediaId: media.id } })) throw new Error("Não foi possível excluir o arquivo."); await loadPage(); setFeedback("Arquivo excluído."); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível excluir o arquivo."); } finally { setBusy(false); }
  }
  async function saveNewCode(event: React.FormEvent) {
    event.preventDefault(); if (!newCode.trim()) return; setBusy(true); setError("");
    try { if (!await changeNfcEditCode({ data: { codigo, codigoEdicao, novoCodigoEdicao: newCode.trim().toUpperCase() } })) throw new Error("Código atual inválido."); setCodigoEdicao(newCode.trim().toUpperCase()); setNewCode(""); setShowPrivacy(false); setFeedback("Código de privacidade alterado. Guarde o novo código."); } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível alterar o código."); } finally { setBusy(false); }
  }

  return <main className="nfc-editor-page"><div className="nfc-editor-shell"><Link className="nfc-editor-brand" to="/catalogo"><Sparkles size={17} /> RF Tecnologia</Link><div className="nfc-editor-card"><div className="nfc-editor-heading"><span className="nfc-icon-bubble"><KeyRound size={20} /></span><div><p className="nfc-eyebrow">Página personalizada</p><h1>Edite sua surpresa</h1><p>Salve texto, fotos e vídeo nesta mesma página.</p></div></div>{!page ? <form onSubmit={unlock} className="nfc-form"><label>Código de edição<Input autoFocus required value={codigoEdicao} onChange={(event) => setCodigoEdicao(event.target.value.toUpperCase())} placeholder="Digite o número do pedido, exemplo: #95A281CAB" /></label><p className="nfc-help"><LockKeyhole size={14} /> Para pedidos com NFC, a senha inicial é o número do pedido.</p><Button type="submit" disabled={busy}>{busy ? "Validando…" : "Abrir edição"}</Button></form> : <><form onSubmit={save} className="nfc-form"><label>Nome da surpresa<Input required value={name} onChange={(event) => setName(event.target.value)} /></label><label>Mensagem<Textarea rows={6} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Escreva uma mensagem especial…" /></label><div className="nfc-media-panel"><div className="nfc-media-heading"><div><strong>Arquivos da página</strong><p className="nfc-help">Até 5 fotos e 1 vídeo de até 250 MB.</p></div><span>{page.medias.filter((media) => media.tipo === "foto").length}/5 fotos · {page.medias.filter((media) => media.tipo === "video").length}/1 vídeo</span></div>{page.medias.length > 0 && <div className="nfc-existing-media">{page.medias.map((media) => <div className="nfc-media-item" key={media.id ?? `${media.url_s3}-${media.ordem}`}>{media.tipo === "foto" ? <img src={media.url_s3} alt="Arquivo da surpresa" /> : <video src={media.url_s3} controls />}{media.id && <div className="nfc-media-actions"><label className="nfc-media-action"><Pencil size={14} /> Editar arquivo<input type="file" accept={media.tipo === "foto" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/webm,video/quicktime"} onChange={(event) => { const file = event.target.files?.[0]; if (file) setReplacementFiles((current) => ({ ...current, [media.id as string]: file })); }} /></label><button type="button" className="nfc-media-action nfc-media-delete" onClick={() => void removeMedia(media)} disabled={busy}><Trash2 size={14} /> Excluir arquivo</button></div>}</div>)}</div>}<label>Adicionar fotos <span className="font-normal text-muted-foreground">(JPG, PNG ou WebP, até 10 MB cada)</span><Input name="fotoArquivos" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={page.medias.filter((media) => media.tipo === "foto").length >= 5} /></label><label>Adicionar vídeo <span className="font-normal text-muted-foreground">(MP4, WebM ou MOV, até 250 MB)</span><Input name="videoArquivo" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={page.medias.some((media) => media.tipo === "video")} /></label></div><label className="nfc-publish-toggle"><input checked={published} onChange={(event) => setPublished(event.target.checked)} type="checkbox" /> Publicar página</label><section className="nfc-privacy-panel"><div><strong>Privacidade da mídia</strong><p className="nfc-help"><LockKeyhole size={14} /> Marque para pedir senha antes de mostrar fotos e vídeo. Desmarcado, a mídia abre diretamente.</p></div><label className="nfc-publish-toggle"><input checked={mediaPrivate} onChange={(event) => setMediaPrivate(event.target.checked)} type="checkbox" /> Tornar mídia privada</label>{mediaPrivate && <Input value={mediaPassword} onChange={(event) => setMediaPassword(event.target.value)} minLength={6} maxLength={64} placeholder="Senha da mídia (mínimo 6 caracteres)" />}</section><div className="nfc-form-actions"><Button type="submit" disabled={busy}><Save size={16} /> {busy ? "Enviando e salvando…" : "Salvar dados"}</Button><Link className="nfc-preview-link" to="/p/$codigo" params={{ codigo }}><Eye size={16} /> Ver página</Link></div><p className="nfc-help"><Image size={14} /> As mídias ficam armazenadas no R2.</p></form></>}{error && <p className="nfc-error">{error}</p>}{feedback && <p className="nfc-success"><CheckCircle2 size={15} /> {feedback}</p>}</div></div></main>;
}
