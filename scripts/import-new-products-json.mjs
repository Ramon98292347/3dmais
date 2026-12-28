import fs from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createClient } from "@supabase/supabase-js";

const sourcePath = process.argv[2] ?? "C:/Users/ramon/Downloads/RF-Novos-Produtos-7-Links.json";

function loadEnv(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    values[key] = value;
  }
  return values;
}

const root = process.cwd();
const env = loadEnv(await fs.readFile(path.join(root, ".env"), "utf8"));
const required = [
  "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "S3_ENDPOINT", "S3_REGION",
  "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_BASE_URL",
];
const missing = required.filter((key) => !env[key]);
if (missing.length) throw new Error(`Variáveis ausentes: ${missing.join(", ")}`);

const source = JSON.parse(await fs.readFile(sourcePath, "utf8"));
if (!Array.isArray(source.produtos) || source.produtos.length === 0) throw new Error("JSON sem produtos.");

const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const storage = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
});
const publicBase = env.S3_PUBLIC_BASE_URL.replace(/\/$/, "");

function slugify(value) {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
}

function extension(contentType, url) {
  const type = contentType.split(";")[0].toLowerCase();
  if (type === "image/png") return ".png";
  if (type === "image/webp") return ".webp";
  if (type === "image/jpeg") return ".jpg";
  return path.extname(new URL(url).pathname).toLowerCase() || ".jpg";
}

async function uploadImage(url, key, expected) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Imagem HTTP ${response.status}: ${url}`);
  const body = Buffer.from(await response.arrayBuffer());
  if (expected?.bytes && body.length !== Number(expected.bytes)) {
    console.warn(`TAMANHO_DIFERENTE ${url}: recebido=${body.length} esperado=${expected.bytes}`);
  }
  const contentType = response.headers.get("content-type")?.split(";")[0] || "image/jpeg";
  const finalKey = key.replace(/\.[^.]+$/, extension(contentType, url));
  await storage.send(new PutObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: finalKey,
    Body: body,
    ContentType: contentType,
    CacheControl: "public, max-age=31536000, immutable",
  }));
  return `${publicBase}/${finalKey}`;
}

const { data: categoryRows, error: categoryError } = await database
  .from("categories").select("id,name").eq("is_active", true);
if (categoryError) throw categoryError;
let category = categoryRows.find((row) => /porta[- ]?canetas/i.test(row.name)) ||
  categoryRows.find((row) => /personalizados/i.test(row.name));
if (!category) {
  const { data, error } = await database.from("categories").insert({
    name: "Porta-canetas", slug: "porta-canetas", sort_order: 10, is_active: true,
  }).select("id,name").single();
  if (error) throw error;
  category = data;
}

const { data: existingRows, error: existingError } = await database
  .from("products").select("id,shopee_id,slug");
if (existingError) throw existingError;
const existingIds = new Set(existingRows.map((row) => String(row.shopee_id)).filter(Boolean));
const existingSlugs = new Set(existingRows.map((row) => row.slug));
const uploaded = new Map();
let createdProducts = 0;
let skippedProducts = 0;
let createdVariants = 0;
let uploadedImages = 0;

async function getImage(url, key, metadata) {
  const cacheKey = `${url}|${key}`;
  if (!uploaded.has(cacheKey)) {
    uploaded.set(cacheKey, await uploadImage(url, key, metadata));
    uploadedImages += 1;
  }
  return uploaded.get(cacheKey);
}

for (const item of source.produtos) {
  if (existingIds.has(String(item.id))) {
    skippedProducts += 1;
    console.log(`SKIP_EXISTENTE ${item.sku}`);
    continue;
  }
  let slug = slugify(item.nome);
  const baseSlug = slug;
  let suffix = 2;
  while (existingSlugs.has(slug)) slug = `${baseSlug}-${suffix++}`;
  existingSlugs.add(slug);
  const gallery = item.galeria ?? [];
  const cover = gallery[0] ?? { url_shopee_referencia: item.foto, s3_key_sugerida: `produtos/${item.sku}/galeria/01.jpg`, ordem: 1 };
  const coverUrl = await getImage(cover.url_shopee_referencia || item.foto, cover.s3_key_sugerida, cover);
  const product = {
    category_id: category.id,
    slug,
    name: item.nome,
    short_description: String(item.descricao || "").slice(0, 220),
    description: item.descricao || item.nome,
    price: Number(item.preco_minimo),
    is_active: Boolean(item.disponivel),
    track_stock: true,
    stock_quantity: Number(item.estoque || 0),
    low_stock_threshold: 3,
    is_featured: false,
    badge: "PERSONALIZÁVEL",
    material: "PETG / impressão 3D",
    dimensions: `${item.dimensoes_produto_cm?.altura ?? "?"} × ${item.dimensoes_produto_cm?.largura ?? "?"} × ${item.dimensoes_produto_cm?.comprimento ?? "?"} cm`,
    production_time: `${item.prazo_postagem_dias ?? 3} dias para postagem`,
    features: ["Personalizado com nome e dedicatória", "Produzido em impressão 3D", "Canetas não inclusas"],
    notes: `Embalagem: ${item.dimensoes_embalagem_cm?.largura ?? 18} × ${item.dimensoes_embalagem_cm?.altura ?? 12} × ${item.dimensoes_embalagem_cm?.comprimento ?? 12} cm; peso embalado: ${item.peso_embalado_g ?? 300} g.`,
    keywords: [item.profissao_modelo, "personalizado", "presente", "impressão 3D"].filter(Boolean),
    shopee_id: String(item.id),
    shopee_url: item.link,
  };
  const { data: inserted, error: productError } = await database.from("products").insert(product).select("id").single();
  if (productError) throw productError;
  const imageRows = [];
  for (const [index, image] of gallery.slice(0, 10).entries()) {
    if (!image.url_shopee_referencia) {
      console.warn(`SEM_URL_GALERIA ${item.sku} arquivo=${image.arquivo}`);
      continue;
    }
    const url = await getImage(image.url_shopee_referencia, image.s3_key_sugerida, image);
    imageRows.push({ product_id: inserted.id, url, alt: `${item.nome} — imagem ${index + 1}`, sort_order: index, is_cover: index === 0 });
  }
  if (!imageRows.some((row) => row.is_cover)) imageRows.push({ product_id: inserted.id, url: coverUrl, alt: item.nome, sort_order: 0, is_cover: true });
  const { error: imageError } = await database.from("product_images").insert(imageRows);
  if (imageError) throw imageError;
  const variants = [];
  const variantImageRows = [];
  for (const [index, variation] of (item.variacoes ?? []).entries()) {
    if (variation.midia?.url_shopee_referencia) {
      const url = await getImage(variation.midia.url_shopee_referencia, variation.midia.s3_key_sugerida, variation.midia);
      const sortOrder = imageRows.length + index;
      if (sortOrder <= 9) {
        variantImageRows.push({
          product_id: inserted.id,
          url,
          alt: `${item.nome} — ${variation.nome}`,
          sort_order: sortOrder,
          is_cover: false,
        });
      } else {
        console.warn(`LIMITE_GALERIA_VARIACAO ${item.sku} variacao=${variation.nome}`);
      }
    }
    variants.push({
      product_id: inserted.id,
      name: variation.nome,
      color: variation.nome,
      price: Number(variation.preco_atual),
      shopee_id: String(variation.id),
      shopee_url: item.link,
      is_active: Boolean(variation.disponivel),
      sort_order: index,
    });
  }
  if (variants.length) {
    const { error: variantError } = await database.from("product_variants").insert(variants);
    if (variantError) throw variantError;
    createdVariants += variants.length;
  }
  if (variantImageRows.length) {
    const { error: variantImageError } = await database.from("product_images").insert(variantImageRows);
    if (variantImageError) throw variantImageError;
  }
  createdProducts += 1;
  console.log(`CREATED ${item.sku} produto=${inserted.id} variacoes=${variants.length}`);
}

console.log(`IMPORT_OK produtos_criados=${createdProducts} produtos_existentes=${skippedProducts} variacoes=${createdVariants} imagens_s3=${uploadedImages}`);
