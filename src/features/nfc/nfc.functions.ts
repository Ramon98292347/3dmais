import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const password = z.string().min(1).refine((s) => new TextEncoder().encode(s).length <= 72, "Senha muito longa.");
const newPassword = password.refine((s) => new TextEncoder().encode(s).length >= 8, "Use ao menos 8 caracteres.");
const code = z.string().trim().regex(/^[a-zA-Z0-9]{6,32}$/).transform((v) => v.toUpperCase());
const editor = z.object({ codigo: code, codigoEdicao: password });
const MIME = z.enum(["image/jpeg","image/png","image/webp","video/mp4","video/webm","video/quicktime"]);
const ext: Record<string,string> = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"};
export type NfcPage = {
 id: string; codigo_publico: string; produto_slug: string|null; nome_exibicao: string; mensagem: string; dados: string;
 foto_capa_url: string|null; video_url: string|null; status: "rascunho"|"ativo"|"bloqueado";
 privacidade: "publico"|"privado"; possuiSenha: boolean; possuiMidiaLegada: boolean;
 medias: { id: string; tipo:"foto"|"video"; url_s3:string; ordem:number }[];
};
export type NfcPublicResult = { estado:"ativar"|"rascunho"|"privado"|"nao_encontrado" } | {estado:"publicado";pagina:NfcPage};

async function database() { const {supabaseAdmin}=await import("@/integrations/supabase/client.server"); return supabaseAdmin as any; }
async function loadRow(codigo:string) {
 const db=await database();
 const {data,error}=await db.from("nfc_paginas").select("id,codigo_publico,produto_slug,nome_exibicao,mensagem,dados,foto_capa_url,video_url,status,privacidade,senha_visualizacao_hash,dono_ativado_em").eq("codigo_publico",codigo).maybeSingle();
 if(error) throw new Error("Não foi possível carregar esta página.");
 return {db,row:data};
}
async function s3() {
 const {S3Client}=await import("@aws-sdk/client-s3");
 const endpoint=process.env["S3_ENDPOINT"];
 const bucket=process.env["NFC_S3_BUCKET"];
 const accessKeyId=process.env["NFC_S3_ACCESS_KEY_ID"] || process.env["S3_ACCESS_KEY_ID"];
 const secretAccessKey=process.env["NFC_S3_SECRET_ACCESS_KEY"] || process.env["S3_SECRET_ACCESS_KEY"];
 if(!endpoint||!bucket||!accessKeyId||!secretAccessKey||bucket===process.env["S3_BUCKET"]) throw new Error("Configure um bucket R2 privado exclusivo do NFC; não use o bucket público do catálogo.");
 return {client:new S3Client({endpoint,region:process.env["S3_REGION"]||"auto",forcePathStyle:true,credentials:{accessKeyId,secretAccessKey},requestChecksumCalculation:"WHEN_REQUIRED",responseChecksumValidation:"WHEN_REQUIRED"}),bucket};
}
async function auth(db:any,codigo:string,segredo:string,escopo:"edicao"|"visualizacao") {
 const {data,error}=await db.rpc("nfc_auth_v2",{p_codigo:codigo,p_segredo:segredo,p_escopo:escopo});
 if(error) throw new Error("Não foi possível verificar o acesso.");
 return data===true;
}
async function serializePage(db:any,row:any):Promise<NfcPage> {
 const {data:media,error}=await db.from("nfc_midias").select("id,tipo,url_s3,object_key,ordem").eq("pagina_id",row.id).order("ordem").order("criado_em");
 if(error) throw new Error("Não foi possível carregar as mídias.");
 const legacy=!!(row.foto_capa_url||row.video_url||media?.some((m:any)=>!m.object_key));
 let signer: Awaited<ReturnType<typeof s3>>|undefined;
 const medias=await Promise.all((media??[]).map(async(m:any)=>{
  let url=m.url_s3;
  if(m.object_key){
   if(!m.object_key.startsWith("nfc/"+row.id+"/")) throw new Error("Mídia inválida.");
   signer ||= await s3();
   const {GetObjectCommand}=await import("@aws-sdk/client-s3");
   const {getSignedUrl}=await import("@aws-sdk/s3-request-presigner");
   url=await getSignedUrl(signer.client,new GetObjectCommand({Bucket:signer.bucket,Key:m.object_key,ResponseCacheControl:"private, no-store"}),{expiresIn:300});
  } else if(row.privacidade==="privado") {url="";}
  return {id:m.id,tipo:m.tipo,url_s3:url,ordem:m.ordem};
 }));
 return {id:row.id,codigo_publico:row.codigo_publico,produto_slug:row.produto_slug,nome_exibicao:row.nome_exibicao,mensagem:row.mensagem,dados:row.dados??"",foto_capa_url:row.privacidade==="publico"?row.foto_capa_url:null,video_url:row.privacidade==="publico"?row.video_url:null,status:row.status,privacidade:row.privacidade,possuiSenha:!!row.senha_visualizacao_hash,possuiMidiaLegada:legacy,medias:medias.filter(m=>m.url_s3)};
}

export const getPublicNfcPage = createServerFn({method:"POST"}).validator((v:unknown)=>z.object({codigo:code,senha:password.optional()}).parse(v)).handler(async({data}):Promise<NfcPublicResult>=>{
 const {db,row}=await loadRow(data.codigo);
 if(!row||row.status==="bloqueado") return {estado:"nao_encontrado"};
 if(!row.dono_ativado_em) return {estado:"ativar"};
 if(row.status!=="ativo") return {estado:"rascunho"};
 if(row.privacidade==="privado"&&(!data.senha||!await auth(db,data.codigo,data.senha,"visualizacao"))) return {estado:"privado"};
 // Não incluir segredos ou chaves de objetos na resposta.
 return {estado:"publicado",pagina:await serializePage(db,row)};
});
export const claimNfcOwner=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({codigo:code,codigoAtivacao:password,senhaEdicao:newPassword}).parse(v)).handler(async({data})=>{
 const db=await database();
 const {data:ok,error}=await db.rpc("nfc_claim_v2",{p_codigo:data.codigo,p_codigo_ativacao:data.codigoAtivacao.trim().toUpperCase(),p_senha:data.senhaEdicao});
 if(error) throw new Error("Não foi possível ativar a peça.");return ok===true;
});
export const validateNfcEditor=createServerFn({method:"POST"}).validator((v:unknown)=>editor.parse(v)).handler(async({data})=>{
 const {db,row}=await loadRow(data.codigo);
 if(!row||!await auth(db,data.codigo,data.codigoEdicao,"edicao"))return null;
 return serializePage(db,row);
});
export const updateNfcPage=createServerFn({method:"POST"}).validator((v:unknown)=>editor.extend({nome:z.string().trim().min(1).max(120),mensagem:z.string().max(5000),dados:z.string().max(2000),privacidade:z.enum(["publico","privado"]),senhaVisualizacao:z.union([z.literal(""),newPassword]),status:z.enum(["rascunho","ativo"])}).parse(v)).handler(async({data})=>{
 const db=await database();
 const {data:ok,error}=await db.rpc("nfc_save_v2",{p_codigo:data.codigo,p_edicao:data.codigoEdicao,p_nome:data.nome,p_mensagem:data.mensagem,p_dados:data.dados,p_privacidade:data.privacidade,p_senha:data.senhaVisualizacao,p_status:data.status});
 if(error){const msg=String(error.message);if(msg.includes("LEGACY_PUBLIC_MEDIA"))throw new Error("Mídias antigas foram armazenadas publicamente. Remova-as e migre para o armazenamento privado antes de ativar a senha.");if(msg.includes("VIEW_PASSWORD_REQUIRED")||msg.includes("INVALID_VIEW_PASSWORD"))throw new Error("Informe uma senha de visualização de 8 caracteres ou mais, diferente da senha de edição.");throw new Error("Não foi possível salvar.");}return ok===true;
});
export const createNfcMediaUpload=createServerFn({method:"POST"}).validator((v:unknown)=>editor.extend({fileName:z.string().min(1).max(180),contentType:MIME,size:z.number().int().positive()}).parse(v)).handler(async({data})=>{
 const max=data.contentType.startsWith("video/")?50*1024*1024:10*1024*1024;
 if(data.size>max)throw new Error("Foto até 10 MB ou vídeo até 50 MB.");
 const {db,row}=await loadRow(data.codigo);
 if(!row||!await auth(db,data.codigo,data.codigoEdicao,"edicao"))throw new Error("Código de edição inválido.");
 const {count}=await db.from("nfc_midias").select("id",{count:"exact",head:true}).eq("pagina_id",row.id);
 const {count:pending}=await db.from("nfc_upload_reservas").select("object_key",{count:"exact",head:true}).eq("pagina_id",row.id).gt("expira_em",new Date().toISOString());
 if(count==null||pending==null||count+pending>=10)throw new Error("Limite de 10 mídias por homenagem.");
 const {client,bucket}=await s3();
 const key="nfc/"+row.id+"/"+crypto.randomUUID()+"."+ext[data.contentType];
 const {error}=await db.from("nfc_upload_reservas").insert({object_key:key,pagina_id:row.id,content_type:data.contentType,tamanho:data.size});
 if(error)throw new Error("Não foi possível reservar o upload.");
 const {PutObjectCommand}=await import("@aws-sdk/client-s3");const {getSignedUrl}=await import("@aws-sdk/s3-request-presigner");
 const uploadUrl=await getSignedUrl(client,new PutObjectCommand({Bucket:bucket,Key:key,ContentType:data.contentType,ContentLength:data.size,CacheControl:"private, no-store",IfNoneMatch:"*"}),{expiresIn:300,signableHeaders:new Set(["content-type","content-length","if-none-match"])});
 return {uploadUrl,key,headers:{"Content-Type":data.contentType,"If-None-Match":"*"}};
});
export const addNfcMedia=createServerFn({method:"POST"}).validator((v:unknown)=>editor.extend({key:z.string().max(200),ordem:z.number().int().min(0).max(1000)}).parse(v)).handler(async({data})=>{
 const {db,row}=await loadRow(data.codigo);
 if(!row||!await auth(db,data.codigo,data.codigoEdicao,"edicao"))throw new Error("Acesso inválido.");
 const {data:reservation}=await db.from("nfc_upload_reservas").select("*").eq("object_key",data.key).eq("pagina_id",row.id).gt("expira_em",new Date().toISOString()).maybeSingle();
 if(!reservation||!data.key.startsWith("nfc/"+row.id+"/"))throw new Error("Upload não autorizado.");
 const {client,bucket}=await s3();const {HeadObjectCommand}=await import("@aws-sdk/client-s3");
 const obj=await client.send(new HeadObjectCommand({Bucket:bucket,Key:data.key}));
 if(obj.ContentLength!==reservation.tamanho||obj.ContentType!==reservation.content_type)throw new Error("Arquivo não corresponde ao upload autorizado.");
 const {count}=await db.from("nfc_midias").select("id",{head:true,count:"exact"}).eq("pagina_id",row.id);
 if(count==null||count>=10)throw new Error("Limite de mídias atingido.");
 const {error}=await db.from("nfc_midias").insert({pagina_id:row.id,tipo:reservation.content_type.startsWith("video/")?"video":"foto",url_s3:"",object_key:data.key,content_type:reservation.content_type,tamanho_bytes:reservation.tamanho,ordem:data.ordem});
 if(error)throw new Error("Não foi possível registrar a mídia.");
 await db.from("nfc_upload_reservas").delete().eq("object_key",data.key);return true;
});
export const removeNfcMedia=createServerFn({method:"POST"}).validator((v:unknown)=>editor.extend({id:z.string().uuid()}).parse(v)).handler(async({data})=>{
 const {db,row}=await loadRow(data.codigo);
 if(!row||!await auth(db,data.codigo,data.codigoEdicao,"edicao"))throw new Error("Acesso inválido.");
 const {data:m}=await db.from("nfc_midias").select("object_key,url_s3").eq("id",data.id).eq("pagina_id",row.id).maybeSingle();
 if(!m)return false;
 const {error}=await db.from("nfc_midias").delete().eq("id",data.id).eq("pagina_id",row.id);
 if(error)throw new Error("Não foi possível remover.");
 if(m.object_key?.startsWith("nfc/"+row.id+"/")){const {client,bucket}=await s3();const {DeleteObjectCommand}=await import("@aws-sdk/client-s3");await client.send(new DeleteObjectCommand({Bucket:bucket,Key:m.object_key}));}
 return true;
});
export const getOrderTracking=createServerFn({method:"POST"}).validator((v:unknown)=>z.object({token:z.string().regex(/^[0-9a-f]{64}$/)}).parse(v)).handler(async({data})=>{
 const db=await database();const {data:result,error}=await db.rpc("public_order_tracking",{p_token:data.token});
 if(error)throw new Error("Não foi possível carregar seu pedido.");return result as null|{referencia:string;criado_em:string;status:string;pagamento:string;itens:{nome:string;quantidade:number}[];nfc:{codigo:string;modelo:string;ativado:boolean}[]};
});
