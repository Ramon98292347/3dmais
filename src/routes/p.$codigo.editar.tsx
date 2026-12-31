import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, Globe, ImagePlus, KeyRound, LockKeyhole, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addNfcMedia, createNfcMediaUpload, claimNfcOwner, removeNfcMedia, updateNfcPage, validateNfcEditor, type NfcPage } from "@/features/nfc/nfc.functions";

export type NfcEditorSearch={secao?:"midias"|"privacidade"|undefined;ativar?:boolean|undefined};
export function validateNfcEditorSearch(search:Record<string,unknown>):NfcEditorSearch{
 return {secao:search["secao"]==="midias"||search["secao"]==="privacidade"?search["secao"]:undefined,ativar:search["ativar"]===true||search["ativar"]==="true"?true:undefined};
}
export const Route=createFileRoute("/p/$codigo/editar")({validateSearch:validateNfcEditorSearch,head:()=>({meta:[{title:"Editar homenagem | RF Tecnologia"},{name:"robots",content:"noindex,nofollow,noarchive"},{name:"referrer",content:"no-referrer"}]}),component:EditNfcPage});
export function EditNfcPage(){
 const {codigo}=Route.useParams();
 const {secao,ativar}=Route.useSearch();
 const [secret,setSecret]=useState(""),[activation,setActivation]=useState(""),[activate,setActivate]=useState(!!ativar),[page,setPage]=useState<NfcPage|null>(null);
 const [privacy,setPrivacy]=useState<"publico"|"privado">("publico");
 const privacyRef=useRef<HTMLElement>(null),mediaRef=useRef<HTMLElement>(null),jumped=useRef(false);
 useEffect(()=>{if(!page||jumped.current)return;jumped.current=true;const target=secao==="privacidade"?privacyRef.current:secao==="midias"?mediaRef.current:null;target?.scrollIntoView?.({behavior:"smooth",block:"start"});},[page,secao]);
 const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(""),[error,setError]=useState("");
 async function refresh(){const result=await validateNfcEditor({data:{codigo,codigoEdicao:secret}});if(!result)throw new Error("Senha de edição inválida.");setPage(result);setPrivacy(result.privacidade)}
 async function unlock(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");try{if(activate){const ok=await claimNfcOwner({data:{codigo,codigoAtivacao:activation,senhaEdicao:secret}});if(!ok)throw new Error("Código de ativação incorreto, utilizado ou indisponível.");}await refresh();if(secao==="privacidade")setPrivacy("privado");setActivation("");}catch(e){setError(e instanceof Error?e.message:"Não foi possível validar o acesso.")}finally{setBusy(false)}}
 async function save(event:React.FormEvent<HTMLFormElement>){event.preventDefault();if(!page)return;const form=new FormData(event.currentTarget);setBusy(true);setError("");setFeedback("");try{
 const saved=await updateNfcPage({data:{codigo,codigoEdicao:secret,nome:String(form.get("nome")||""),mensagem:String(form.get("mensagem")||""),dados:String(form.get("dados")||""),privacidade:form.get("privacidade")==="publico"?"publico":"privado",senhaVisualizacao:String(form.get("senha")||""),status:form.get("publicar")==="on"?"ativo":"rascunho"}});
 if(!saved)throw new Error("Não foi possível salvar. Confira a senha de edição.");await refresh();setFeedback("Configurações salvas.");
 }catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.")}finally{setBusy(false)}}
 async function upload(event:React.ChangeEvent<HTMLInputElement>){
 if(privacy==="privado"&&page?.privacidade!=="privado"){event.currentTarget.value="";setError("Salve a página como privada antes de enviar mídias privadas.");return;}
 const input=event.currentTarget,files=[...(input.files??[])];setBusy(true);setError("");setFeedback("");let n=0;
 try{for(const file of files){const contentType=file.type as "image/jpeg"|"image/png"|"image/webp"|"video/mp4"|"video/webm"|"video/quicktime";
 const signed=await createNfcMediaUpload({data:{codigo,codigoEdicao:secret,fileName:file.name,contentType,size:file.size}});
 const r=await fetch(signed.uploadUrl,{method:"PUT",headers:signed.headers,body:file});if(!r.ok)throw new Error("Falha ao enviar arquivo ao armazenamento privado.");
 await addNfcMedia({data:{codigo,codigoEdicao:secret,key:signed.key,ordem:(page?.medias.length??0)+n}});n++;}await refresh();setFeedback(n+" arquivo(s) enviado(s).");
 }catch(e){setError(e instanceof Error?e.message:"Falha no upload.");if(n)await refresh().catch(()=>{});}finally{input.value="";setBusy(false)}}
 async function remove(id:string){if(!window.confirm("Remover este arquivo da homenagem?"))return;setBusy(true);setError("");try{await removeNfcMedia({data:{codigo,codigoEdicao:secret,id}});await refresh()}catch{setError("Não foi possível remover.")}finally{setBusy(false)}}
 return <main className="nfc-editor-page"><div className="nfc-editor-shell"><Link className="nfc-editor-brand" to="/catalogo"><Sparkles size={17}/> RF Tecnologia</Link><div className="nfc-editor-card"><div className="nfc-editor-heading"><span className="nfc-icon-bubble"><KeyRound size={20}/></span><div><p className="nfc-eyebrow">NFC + QR Code</p><h1>{page?"Personalize sua homenagem":"Acesse sua peça"}</h1><p>O mesmo link funciona pelo NFC e pelo QR Code.</p></div></div>
 {!page?<><div className="flex flex-wrap gap-2 mb-4"><Button variant={!activate?"default":"outline"} onClick={()=>setActivate(false)}>Já tenho senha</Button><Button variant={activate?"default":"outline"} onClick={()=>setActivate(true)}>Ativar pela primeira vez</Button></div><form onSubmit={unlock} className="nfc-form">{activate&&<label>Código de ativação<Input value={activation} required onChange={e=>setActivation(e.target.value)} placeholder="Código recebido da RF"/></label>}<label>{activate?"Crie uma senha de edição (mínimo 8 caracteres)":"Senha ou código de edição"}<Input type="password" autoComplete="off" value={secret} required onChange={e=>setSecret(e.target.value)}/></label><Button type="submit" disabled={busy}>{activate?"Ativar peça":"Entrar para editar"}</Button></form></>:<>
 <form onSubmit={save} className="nfc-form" key={page.status+page.privacidade+page.nome_exibicao+page.mensagem+page.dados}>
 <label>Nome da homenagem<Input name="nome" required defaultValue={page.nome_exibicao}/></label>
 <label>Mensagem<Textarea name="mensagem" rows={5} defaultValue={page.mensagem}/></label>
 <label>Outros dados que deseja compartilhar<Textarea name="dados" rows={3} defaultValue={page.dados}/></label>
 
 <section ref={privacyRef} className="nfc-settings-section" aria-label="Privacidade e senha">
 <h2><LockKeyhole size={20}/> Privacidade e senha</h2>
 <p>Escolha quem poderá abrir sua homenagem ao ler o QR Code ou aproximar o celular do NFC.</p>
 <div className="nfc-privacy-options" role="radiogroup" aria-label="Visibilidade da homenagem">
 <label className={privacy==="publico"?"selected":""}><input type="radio" name="privacidade" value="publico" checked={privacy==="publico"} onChange={()=>setPrivacy("publico")}/><Globe size={20}/><span><strong>Pública</strong><small>Qualquer pessoa com o link pode ver.</small></span></label>
 <label className={privacy==="privado"?"selected":""}><input type="radio" name="privacidade" value="privado" checked={privacy==="privado"} onChange={()=>setPrivacy("privado")}/><LockKeyhole size={20}/><span><strong>Privada</strong><small>Abre somente com a senha de visualização.</small></span></label>
 </div>
 {privacy==="privado"&&<label>{page.possuiSenha?"Trocar senha de visualização (opcional)":"Cadastrar senha de visualização"}<Input type="password" name="senha" minLength={8} required={!page.possuiSenha} autoComplete="new-password" placeholder="Mínimo 8 caracteres, diferente da senha de edição"/><small>Compartilhe apenas esta senha com quem poderá ver a homenagem. Sua senha de edição continua exclusiva.</small></label>}
 </section>
 {page.possuiMidiaLegada&&<p className="nfc-error">Mídias antigas públicas precisam ser migradas ao R2 privado. Não será possível proteger arquivos ainda públicos com senha.</p>}
 <label className="nfc-publish-toggle"><input name="publicar" type="checkbox" defaultChecked={page.status==="ativo"}/> Publicar página</label>
 <div className="nfc-form-actions"><Button type="submit" disabled={busy}><Save size={16}/> Salvar página</Button><Link className="nfc-preview-link" to="/p/$codigo" params={{codigo}}><Eye size={16}/> Ver homenagem</Link></div>
 </form>
 
 <section ref={mediaRef} className="nfc-form nfc-settings-section mt-6" aria-label="Cadastrar fotos e vídeos"><h2><ImagePlus size={20}/> Cadastrar fotos e vídeos</h2>
 <p>Adicione suas lembranças. Até 10 arquivos, fotos até 10 MB e vídeos até 50 MB. {page.status==="ativo"&&page.privacidade==="publico"?"Os novos arquivos aparecem imediatamente na página pública. Se desejar protegê-los, salve a privacidade como privada antes do envio.":"Você controla a publicação e o acesso na seção acima."}</p>
 <label className="nfc-upload-label">Selecionar fotos ou vídeos<Input type="file" multiple disabled={busy||(privacy==="privado"&&page.privacidade!=="privado")} accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={upload}/></label><div className="grid gap-3 grid-cols-2">{page.medias.map(m=><div key={m.id} className="rounded-xl border p-2">{m.tipo==="foto"?<img src={m.url_s3} alt="Foto da homenagem" className="w-full rounded-md"/>:<video src={m.url_s3} controls className="w-full rounded-md"/>}<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void remove(m.id)}>Remover</Button></div>)}</div><Button variant="ghost" onClick={()=>{setPage(null);setSecret("");setFeedback("");jumped.current=false}}>Sair da edição</Button></section></>}
 {error&&<p role="alert" className="nfc-error">{error}</p>}{feedback&&<p className="nfc-success">{feedback}</p>}</div></div></main>;
}
