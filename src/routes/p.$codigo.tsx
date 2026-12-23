import { useEffect, useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Heart, LockKeyhole, Pencil, Sparkles } from "lucide-react";
import { getPublicNfcPage } from "@/features/nfc/nfc.functions";

export const Route = createFileRoute("/p/$codigo")({
  loader: ({ params }) => getPublicNfcPage({ data: { codigo: params.codigo } }),
  head: () => ({ meta: [{ title: "Uma surpresa para você | RF Tecnologia" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: PublicNfcPage,
});

function PublicNfcPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (pathname.endsWith("/editar")) return <Outlet />;
  const page = Route.useLoaderData();
  const photos = page?.medias.filter((media) => media.tipo === "foto") ?? [];
  const [photoIndex, setPhotoIndex] = useState(0);
  useEffect(() => { if (photos.length < 2) return; const timer = window.setInterval(() => setPhotoIndex((current) => (current + 1) % photos.length), 10_000); return () => window.clearInterval(timer); }, [photos.length]);
  if (!page) return <NfcMessage codigo={Route.useParams().codigo} title="Página ainda não publicada" text="Esta página existe, mas ainda não foi publicada. Informe o código de edição para adicionar fotos, vídeos e publicar." />;
  return (
    <main className="nfc-public-page">
      <div className="nfc-public-glow" />
      <section className="nfc-public-card">
        <div className="nfc-brand-mark"><Sparkles size={16} /> RF Tecnologia</div>
        {page.video_url ? <video className="nfc-video nfc-cover" src={page.video_url} controls playsInline preload="metadata" /> : photos.length ? <div className="nfc-slideshow"><img className="nfc-cover" src={photos[photoIndex]?.url_s3 ?? page.foto_capa_url ?? ""} alt={`Imagem da surpresa ${photoIndex + 1}`} /><span>{photoIndex + 1} / {photos.length}</span></div> : page.foto_capa_url ? <img className="nfc-cover" src={page.foto_capa_url} alt="Imagem da surpresa" /> : <div className="nfc-cover nfc-cover-empty"><Heart size={38} /><span>Uma surpresa foi preparada para você</span></div>}
        <div className="nfc-public-copy"><p className="nfc-eyebrow">Uma mensagem especial</p><h1>{page.nome_exibicao}</h1><p className="nfc-message">{page.mensagem || "Esta página foi criada com carinho especialmente para você."}</p></div>
        <div className="nfc-public-footer"><span><Sparkles size={14} /> Feito com carinho</span><Link to="/p/$codigo/editar" params={{ codigo: page.codigo_publico }}><Pencil size={14} /> Editar conteúdo</Link></div>
      </section>
    </main>
  );
}

function NfcMessage({ codigo, title, text }: { codigo: string; title: string; text: string }) {
  return <main className="nfc-public-page"><div className="nfc-public-card nfc-message-card"><LockKeyhole size={34} /><h1>{title}</h1><p>{text}</p><Link className="nfc-back-link" to="/p/$codigo/editar" params={{ codigo }}>Informar código de edição</Link><Link className="nfc-back-link" to="/catalogo">Voltar ao catálogo</Link></div></main>;
}
