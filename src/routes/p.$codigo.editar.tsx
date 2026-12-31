import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, KeyRound, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addNfcMedia, createNfcMediaUpload, claimNfcOwner, removeNfcMedia, updateNfcPage, validateNfcEditor, type NfcPage } from "@/features/nfc/nfc.functions";

export const Route=createFileRoute("/p/$codigo/editar")({head:()=>({meta:[{title:"Editar homenagem | RF Tecnologia"},{name:"robots",content:"noindex,nofollow,noarchive"},{name:"referrer",content:"no-referrer"}]}),component:EditNfcPage});
function EditNfcPage(){
 const {codigo}=Route.useParams();
 const [secret,setSecret]=useState(""),[activation,setActivation]=useState(""),[activate,setActivate]=useState(false),[page,setPage]=useState<NfcPage|null>(null);
 const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(""),[error,setError]=useState("");
 async function refresh(){const result=await validateNfcEditor({data:{codigo,codigoEdicao:secret}});if(!result)throw new Error("Senha de edição inválida.");setPage(result)}
 async function unlock(event:React.FormEvent){event.preventDefault();setBusy(true);setError("");try{if(activate){const ok=await claimNfcOwner({data:{codigo,codigoAtivacao:activation,senhaEdicao:secret}});if(!ok)throw new Error("Código de ativação incorreto, utilizado ou indisponível.");}await refresh();setActivation("");}catch(e){setError(e instanceof Error?e.message:"Não foi possível validar o acesso.")}finally{setBusy(false)}}
 async function save(event:React.FormEvent<HTMLFormElement>){event.preventDefault();if(!page)return;const form=new FormData(event.currentTarget);setBusy(true);setError("");setFeedback("");try{
 const saved=await updateNfcPage({data:{codigo,codigoEdicao:secret,nome:String(form.get("nome")||""),mensagem:String(form.get("mensagem")||""),dados:String(form.get("dados")||""),privacidade:form.get("privacidade")==="publico"?"publico":"privado",senhaVisualizacao:String(form.get("senha")||""),status:form.get("publicar")==="on"?"ativo":"rascunho"}});
 if(!saved)throw new Error("Não foi possível salvar. Confira a senha de edição.");await refresh();setFeedback("Configurações salvas.");
 }catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.")}finally{setBusy(false)}}
 async function upload(event:React.ChangeEvent<HTMLInputElement>){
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
 <label>Privacidade<select name="privacidade" className="w-full rounded-md border px-3 py-2 bg-background" defaultValue={page.privacidade}><option value="publico">Pública · abre diretamente</option><option value="privado">Privada · exige senha</option></select></label>
 <label>{page.possuiSenha?"Trocar senha de visualização (opcional)":"Senha de visualização para modo privado"}<Input type="password" name="senha" autoComplete="off" placeholder="Diferente da senha de edição"/></label>
 {page.possuiMidiaLegada&&<p className="nfc-error">Mídias antigas públicas precisam ser migradas ao R2 privado. Não será possível proteger arquivos ainda públicos com senha.</p>}
 <label className="nfc-publish-toggle"><input name="publicar" type="checkbox" defaultChecked={page.status==="ativo"}/> Publicar página</label>
 <div className="nfc-form-actions"><Button type="submit" disabled={busy}><Save size={16}/> Salvar página</Button><Link className="nfc-preview-link" to="/p/$codigo" params={{codigo}}><Eye size={16}/> Ver homenagem</Link></div>
 </form>
 <div className="nfc-form mt-6"><label>Fotos e vídeos (10 arquivos, fotos até 10 MB e vídeos até 50 MB)<Input type="file" multiple disabled={busy} accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={upload}/></label><div className="grid gap-3 grid-cols-2">{page.medias.map(m=><div key={m.id} className="rounded-xl border p-2">{m.tipo==="foto"?<img src={m.url_s3} alt="Foto da homenagem" className="w-full rounded-md"/>:<video src={m.url_s3} controls className="w-full rounded-md"/>}<Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void remove(m.id)}>Remover</Button></div>)}</div><Button variant="ghost" onClick={()=>{setPage(null);setSecret("");setFeedback("")}}>Sair da edição</Button></div></>}
 {error&&<p role="alert" className="nfc-error">{error}</p>}{feedback&&<p className="nfc-success">{feedback}</p>}</div></div></main>;
}
