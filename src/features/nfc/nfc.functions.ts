import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

const codeSchema = z.string().trim().min(6).max(16);
const publicCodeSchema = z.string().trim().min(6).max(16).transform((value) => value.toUpperCase());
const editorInput = z.object({ codigo: publicCodeSchema, codigoEdicao: codeSchema });

export type NfcPage = {
  id: string;
  codigo_publico: string;
  produto_slug: string | null;
  nome_exibicao: string;
  mensagem: string;
  foto_capa_url: string | null;
  video_url: string | null;
  status: "rascunho" | "ativo" | "bloqueado";
  pedido_id?: string | null;
  midia_privada: boolean;
  medias: { id?: string; tipo: "foto" | "video"; url_s3: string; ordem: number; tamanho_bytes?: number | null }[];
};

const safePage = (page: unknown): NfcPage | null => {
  if (!page || typeof page !== "object") return null;
  const value = page as Record<string, unknown>;
  if (typeof value.id !== "string" || typeof value.codigo_publico !== "string") return null;
  return {
    id: value.id,
    codigo_publico: value.codigo_publico,
    produto_slug: typeof value.produto_slug === "string" ? value.produto_slug : null,
    nome_exibicao: typeof value.nome_exibicao === "string" ? value.nome_exibicao : "Minha surpresa",
    mensagem: typeof value.mensagem === "string" ? value.mensagem : "",
    foto_capa_url: typeof value.foto_capa_url === "string" ? value.foto_capa_url : null,
    video_url: typeof value.video_url === "string" ? value.video_url : null,
    status: value.status === "ativo" || value.status === "bloqueado" ? value.status : "rascunho",
    pedido_id: typeof value.pedido_id === "string" ? value.pedido_id : null,
    midia_privada: value.midia_privada === true,
    medias: Array.isArray(value.medias) ? value.medias.filter((media): media is { id?: string; tipo: "foto" | "video"; url_s3: string; ordem: number; tamanho_bytes?: number | null } => Boolean(media && typeof media === "object" && (((media as Record<string, unknown>).tipo === "foto") || ((media as Record<string, unknown>).tipo === "video")) && typeof (media as Record<string, unknown>).url_s3 === "string")).map((media) => ({ id: typeof (media as Record<string, unknown>).id === "string" ? (media as Record<string, unknown>).id as string : undefined, tipo: media.tipo, url_s3: media.url_s3, ordem: typeof media.ordem === "number" ? media.ordem : 0, tamanho_bytes: typeof (media as Record<string, unknown>).tamanho_bytes === "number" ? (media as Record<string, unknown>).tamanho_bytes as number : null })).sort((a, b) => a.ordem - b.ordem) : [],
  };
};

export const getPublicNfcPage = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ codigo: publicCodeSchema }).parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: rows, error } = await database.rpc("nfc_get_public_page", { p_codigo_publico: data.codigo });
    if (error) throw new Error("Não foi possível carregar esta surpresa.");
    const page = safePage(Array.isArray(rows) ? rows[0] : rows);
    if (!page) return null;
    const { data: mediaRows } = page.midia_privada ? { data: [] } : await database.rpc("nfc_get_public_media", { p_codigo_publico: data.codigo });
    return { ...page, medias: Array.isArray(mediaRows) ? mediaRows : [] };
  });

export const validateNfcEditor = createServerFn({ method: "POST" })
  .validator((input: unknown) => editorInput.parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: rows, error } = await database.rpc("nfc_get_editor_page", {
      p_codigo_publico: data.codigo,
      p_codigo_edicao: data.codigoEdicao,
    });
    if (error) throw new Error("Não foi possível validar o código agora.");
    const page = safePage(Array.isArray(rows) ? rows[0] : rows);
    if (!page) return null;
    const { data: mediaRows } = await database.rpc("nfc_get_editor_media", { p_codigo_publico: data.codigo, p_codigo_edicao: data.codigoEdicao });
    return { ...page, medias: Array.isArray(mediaRows) ? mediaRows : [] };
  });

export const updateNfcPage = createServerFn({ method: "POST" })
  .validator((input: unknown) => editorInput.extend({
    nome: z.string().trim().min(1).max(120),
    mensagem: z.string().max(5000),
    fotoCapaUrl: z.string().url().or(z.literal("")),
    videoUrl: z.string().url().or(z.literal("")),
    status: z.enum(["rascunho", "ativo"]),
    midiaPrivada: z.boolean(),
    midiaSenha: z.string().trim().min(6).max(64).or(z.literal("")),
  }).parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: updated, error } = await database.rpc("nfc_update_page", {
      p_codigo_publico: data.codigo,
      p_codigo_edicao: data.codigoEdicao,
      p_nome_exibicao: data.nome,
      p_mensagem: data.mensagem,
      p_foto_capa_url: data.fotoCapaUrl || null,
      p_video_url: data.videoUrl || null,
      p_status: data.status,
      p_midia_privada: data.midiaPrivada,
      p_midia_senha: data.midiaSenha || null,
    });
    if (error) throw new Error("Não foi possível salvar esta página.");
    return Boolean(updated);
  });

export const unlockPrivateNfcMedia = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ codigo: publicCodeSchema, senha: z.string().trim().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: valid, error: validationError } = await database.rpc("nfc_validate_private_media", { p_codigo_publico: data.codigo, p_senha: data.senha });
    if (validationError || !valid) return null;
    const { data: mediaRows, error } = await database.rpc("nfc_get_private_media", { p_codigo_publico: data.codigo, p_senha: data.senha });
    if (error) throw new Error("Não foi possível validar a senha.");
    return Array.isArray(mediaRows) && mediaRows.length > 0 ? mediaRows : null;
  });

export const createNfcMediaUpload = createServerFn({ method: "POST" })
  .validator((input: unknown) => editorInput.extend({
    fileName: z.string().trim().min(1).max(180),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"]),
    size: z.number().int().positive(),
  }).parse(input))
  .handler(async ({ data }) => {
    const maxSize = data.contentType.startsWith("video/") ? 250 * 1024 * 1024 : 10 * 1024 * 1024;
    if (data.size > maxSize) throw new Error(data.contentType.startsWith("video/") ? "O vídeo deve ter no máximo 250 MB." : "A imagem deve ter no máximo 10 MB.");
    const database = supabase as any;
    const { data: rows, error: validationError } = await database.rpc("nfc_get_editor_page", { p_codigo_publico: data.codigo, p_codigo_edicao: data.codigoEdicao });
    if (validationError || !safePage(Array.isArray(rows) ? rows[0] : rows)) throw new Error("Código de edição inválido.");
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
    const endpoint = process.env["S3_ENDPOINT"];
    const region = process.env["S3_REGION"];
    const bucket = process.env["S3_BUCKET"];
    const accessKeyId = process.env["S3_ACCESS_KEY_ID"];
    const secretAccessKey = process.env["S3_SECRET_ACCESS_KEY"];
    const publicBaseUrl = process.env["S3_PUBLIC_BASE_URL"]?.replace(/\/$/, "");
    if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) throw new Error("O armazenamento S3 ainda não está configurado no servidor.");
    const extension = data.fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
    const key = `nfc/${data.codigo}/${crypto.randomUUID()}.${extension}`;
    const client = new S3Client({ region, endpoint, forcePathStyle: true, credentials: { accessKeyId, secretAccessKey } });
    const command = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: data.contentType, CacheControl: "public, max-age=31536000, immutable" });
    const uploadUrl = await getSignedUrl(client, command, { expiresIn: 900 });
    return { uploadUrl, publicUrl: `${publicBaseUrl}/${key}`, key };
  });

export const addNfcMedia = createServerFn({ method: "POST" })
  .validator((input: unknown) => editorInput.extend({ tipo: z.enum(["foto", "video"]), url: z.string().url(), tamanho: z.number().int().positive(), ordem: z.number().int().min(0).max(1000) }).parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: added, error } = await database.rpc("nfc_add_media", { p_codigo_publico: data.codigo, p_codigo_edicao: data.codigoEdicao, p_tipo: data.tipo, p_url_s3: data.url, p_tamanho_bytes: data.tamanho, p_ordem: data.ordem });
    if (error) throw new Error(`Não foi possível registrar a mídia: ${error.message}`);
    if (!added) throw new Error("Não foi possível registrar a mídia: código inválido ou página bloqueada.");
    return true;
  });

export const deleteNfcMedia = createServerFn({ method: "POST" })
  .validator((input: unknown) => editorInput.extend({ mediaId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: deleted, error } = await database.rpc("nfc_delete_media", { p_codigo_publico: data.codigo, p_codigo_edicao: data.codigoEdicao, p_media_id: data.mediaId });
    if (error) throw new Error("Não foi possível excluir a mídia.");
    return Boolean(deleted);
  });

export const changeNfcEditCode = createServerFn({ method: "POST" })
  .validator((input: unknown) => editorInput.extend({ novoCodigoEdicao: z.string().trim().min(6).max(16) }).parse(input))
  .handler(async ({ data }) => {
    const database = supabase as any;
    const { data: changed, error } = await database.rpc("nfc_change_edit_code", { p_codigo_publico: data.codigo, p_codigo_edicao: data.codigoEdicao, p_novo_codigo: data.novoCodigoEdicao });
    if (error) throw new Error("Não foi possível alterar o código de privacidade.");
    return Boolean(changed);
  });
