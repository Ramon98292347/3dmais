import { useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Heart, ImagePlus, LockKeyhole, Pencil, Sparkles } from "lucide-react";
import { getPublicNfcPage, type NfcPublicResult } from "@/features/nfc/nfc.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/p/$codigo")({
  loader: ({params})=>getPublicNfcPage({data:{codigo:params.codigo}}),
  head:()=>({meta:[{title:"Uma surpresa para você | RF Tecnologia"},{name:"robots",content:"noindex,nofollow,noarchive"},{name:"referrer",content:"no-referrer"}]}),
  component:PublicNfcLayout,
});
function PublicNfcLayout(){
 const pathname=useRouterState({select:s=>s.location.pathname});
 return pathname.endsWith("/editar")?<Outlet/>:<PublicNfcPage/>;
}
function PublicNfcPage(){
 const {codigo}=Route.useParams();
 const initial=Route.useLoaderData();
 const [unlocked,setUnlocked]=useState<NfcPublicResult|null>(null),[senha,setSenha]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const current=unlocked??initial;
 async function open(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");try{const result=await getPublicNfcPage({data:{codigo,senha}});if(result.estado!=="publicado")setError("Senha incorreta ou acesso temporariamente limitado.");else{setUnlocked(result);setSenha("");}}catch{setError("Não foi possível abrir a homenagem agora.");}finally{setBusy(false)}}
 const ownerActions=<OwnerActions codigo={codigo} ativar={current.estado==="ativar"}/>;
 if(current.estado==="nao_encontrado")return <main className="nfc-public-page"><section className="nfc-public-card nfc-message-card"><Heart size={34}/><h1>Link não encontrado</h1><p>Confira o endereço da sua peça.</p></section></main>;
 if(current.estado==="ativar"||current.estado==="rascunho")return <main className="nfc-public-page"><section className="nfc-public-card nfc-message-card"><Sparkles size={34}/><h1>{current.estado==="ativar"?"Ativar minha peça":"Uma homenagem está sendo preparada"}</h1><p>{current.estado==="ativar"?"Use o código recebido na compra para cadastrar sua página. O NFC e o QR Code apontam para este mesmo endereço.":"O proprietário ainda não publicou o conteúdo."}</p>{ownerActions}</section></main>;
 if(current.estado==="privado")return <main className="nfc-public-page"><section className="nfc-public-card nfc-message-card"><LockKeyhole size={34}/><h1>Homenagem privada</h1><p>Digite a senha de visualização compartilhada pelo proprietário.</p><form onSubmit={open} className="nfc-form"><Input type="password" autoComplete="off" required aria-label="Senha de visualização" value={senha} onChange={e=>setSenha(e.target.value)}/><Button disabled={busy} type="submit">{busy?"Verificando…":"Abrir homenagem"}</Button></form>{error&&<p role="alert" className="nfc-error">{error}</p>}{ownerActions}</section></main>;
 if(current.estado!=='publicado') return null;
 const page=current.pagina;
 const media=page.medias;
 return <main className="nfc-public-page"><div className="nfc-public-glow"/><section className="nfc-public-card"><div className="nfc-brand-mark"><Sparkles size={16}/> RF Tecnologia</div>
 {page.video_url?<video className="nfc-video nfc-cover" src={page.video_url} controls playsInline preload="metadata"/>:page.foto_capa_url?<img className="nfc-cover" src={page.foto_capa_url} alt="Imagem da homenagem"/>:media.length===0?<div className="nfc-cover nfc-cover-empty"><Heart size={38}/><span>Uma lembrança especial</span></div>:null}
 <div className="nfc-public-copy"><p className="nfc-eyebrow">Uma mensagem especial</p><h1>{page.nome_exibicao}</h1><p className="nfc-message whitespace-pre-wrap">{page.mensagem}</p>{page.dados&&<p className="nfc-message whitespace-pre-wrap">{page.dados}</p>}</div>
 <div className="grid gap-3 p-4">{media.map(m=>m.tipo==="foto"?<img key={m.id} className="w-full rounded-xl object-contain" src={m.url_s3} alt="Foto da homenagem" loading="lazy"/>:<video key={m.id} className="w-full rounded-xl" src={m.url_s3} controls playsInline preload="metadata"/>)}</div>
 <div className="nfc-public-footer"><span><Sparkles size={14}/> Feito com carinho</span>{page.privacidade==="privado"&&<Button variant="ghost" onClick={()=>setUnlocked(null)}>Fechar homenagem</Button>}</div>{ownerActions}</section></main>;
}

export function OwnerActions({codigo, ativar=false}:{codigo:string;ativar?:boolean}){
 return <section className="nfc-owner-actions" aria-label="Opções do proprietário">
 <div className="nfc-owner-title"><Pencil size={16}/><strong>Personalize sua peça</strong></div>
 <p>Esta peça é sua? Adicione suas mídias ou proteja a homenagem. Só o proprietário pode fazer alterações.</p>
 <div className="nfc-owner-buttons">
  <Button asChild><Link to="/p/$codigo/editar" params={{codigo}} search={{secao:"midias",ativar}}><ImagePlus size={18}/> Cadastrar fotos e vídeos</Link></Button>
  <Button asChild variant="outline"><Link to="/p/$codigo/editar" params={{codigo}} search={{secao:"privacidade",ativar}}><LockKeyhole size={18}/> Privacidade e senha</Link></Button>
 </div>
 </section>;
}
