import { useEffect, useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Heart, LockKeyhole, Pencil, Sparkles } from "lucide-react";
import { getPublicNfcPage, unlockPrivateNfcMedia } from "@/features/nfc/nfc.functions";

export const Route = createFileRoute("/p/$codigo")({
  loader: ({ params }) => getPublicNfcPage({ data: { codigo: params.codigo } }),
  head: () => ({ meta: [{ title: "Uma surpresa para você | RF Tecnologia" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: PublicNfcPage,
});

function PublicNfcPage() {
  const { codigo } = Route.useParams();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const page = Route.useLoaderData();
  const [media, setMedia] = useState(page?.medias ?? []);
  const [mediaPassword, setMediaPassword] = useState("");
  const [mediaUnlocked, setMediaUnlocked] = useState(!page?.midia_privada);
  const [mediaError, setMediaError] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const photos = media.filter((item) => item.tipo === "foto");
  const video = media.find((item) => item.tipo === "video");
  const [photoIndex, setPhotoIndex] = useState(0);
  useEffect(() => { if (photos.length < 2) return; const timer = window.setInterval(() => setPhotoIndex((current) => (current + 1) % photos.length), 10_000); return () => window.clearInterval(timer); }, [photos.length]);
  async function unlockMedia(event: React.FormEvent) {
    event.preventDefault(); setUnlocking(true); setMediaError("");
    try {
      const unlocked = await unlockPrivateNfcMedia({ data: { codigo, senha: mediaPassword } });
      if (!unlocked) throw new Error("Senha da mídia inválida.");
      setMedia(unlocked); setMediaUnlocked(true);
    } catch (cause) { setMediaError(cause instanceof Error ? cause.message : "Não foi possível abrir a mídia."); } finally { setUnlocking(false); }
  }
  if (pathname.endsWith("/editar")) return <Outlet />;
  if (!page) return <NfcMessage codigo={Route.useParams().codigo} title="Página ainda não publicada" text="Esta página existe, mas ainda não foi publicada. Informe o código de edição para adicionar fotos, vídeos e publicar." />;
  return (
    <main className="nfc-public-page">
      <div className="nfc-public-glow" />
      <section className="nfc-public-card">
        <div className="nfc-brand-mark"><Sparkles size={16} /> RF Tecnologia</div>
        {!mediaUnlocked ? <div className="nfc-private-media"><LockKeyhole size={34} /><h2>Mídia protegida</h2><p>Digite a senha para ver as fotos e o vídeo.</p><form onSubmit={unlockMedia}><input value={mediaPassword} onChange={(event) => setMediaPassword(event.target.value)} placeholder="Senha da mídia" autoComplete="off" /><button type="submit" disabled={unlocking}>{unlocking ? "Abrindo…" : "Abrir mídia"}</button></form>{mediaError && <small>{mediaError}</small>}</div> : <>{photos.length ? <div className="nfc-slideshow"><img className="nfc-cover" src={photos[photoIndex]?.url_s3 ?? page.foto_capa_url ?? ""} alt={`Imagem da surpresa ${photoIndex + 1}`} /><span>{photoIndex + 1} / {photos.length}</span></div> : page.foto_capa_url ? <img className="nfc-cover" src={page.foto_capa_url} alt="Imagem da surpresa" /> : null}{video ? <video className="nfc-video" src={video.url_s3} controls playsInline preload="metadata" /> : null}{!photos.length && !video && !page.foto_capa_url && <div className="nfc-cover nfc-cover-empty"><Heart size={38} /><span>Uma surpresa foi preparada para você</span></div>}</>}
        <div className="nfc-public-copy"><p className="nfc-eyebrow">Uma mensagem especial</p><h1>{page.nome_exibicao}</h1><p className="nfc-message">{page.mensagem || "Esta página foi criada com carinho especialmente para você."}</p></div>
        <div className="nfc-public-footer"><span><Sparkles size={14} /> Feito com carinho</span><a href={`/p/${page.codigo_publico}/editar`}><Pencil size={14} /> Área de edição</a></div>
      </section>
    </main>
  );
}

function NfcMessage({ codigo, title, text }: { codigo: string; title: string; text: string }) {
  return <main className="nfc-public-page"><div className="nfc-public-card nfc-message-card"><LockKeyhole size={34} /><h1>{title}</h1><p>{text}</p><a className="nfc-back-link" href={`/p/${codigo}/editar`}>Informar código de edição</a><Link className="nfc-back-link" to="/catalogo">Voltar ao catálogo</Link></div></main>;
}
