import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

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

function shopeeId(url) {
  return url?.match(/\.(\d+)$/)?.[1] ?? null;
}

function splitVariation(value) {
  const parts = String(value || "").split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return { name: parts[0] || "Padrão", color: parts[0] || null };
  return { name: parts.slice(0, -1).join(", "), color: parts.at(-1) };
}

const root = process.cwd();
const env = loadEnv(await fs.readFile(path.join(root, ".env"), "utf8"));
if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY não está preenchida.");
const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const source = JSON.parse(await fs.readFile("C:/Users/ramon/Downloads/produtos-rf-com-variacoes.json", "utf8"));

const { data: products, error: productsError } = await database
  .from("products")
  .select("id,name,shopee_id,shopee_url");
if (productsError) throw productsError;
const byShopeeId = new Map(products.filter((product) => product.shopee_id).map((product) => [String(product.shopee_id), product]));

let importedProducts = 0;
let importedVariants = 0;
let unmatched = 0;
for (const item of source.produtos ?? []) {
  const product = byShopeeId.get(shopeeId(item.link_shopee));
  if (!product) {
    unmatched += 1;
    console.warn(`SEM_PRODUTO ${item.nome}`);
    continue;
  }
  const { error: productError } = await database.from("products").update({
    price: Number(item.preco_a_partir_de),
    shopee_url: item.link_shopee,
  }).eq("id", product.id);
  if (productError) throw productError;
  const { error: clearError } = await database.from("product_variants").delete().eq("product_id", product.id);
  if (clearError) throw clearError;
  const variants = (item.variacoes ?? []).map((variation, index) => {
    const parsed = splitVariation(variation.nome);
    return {
      product_id: product.id,
      name: parsed.name,
      color: parsed.color,
      price: Number(variation.preco),
      shopee_id: shopeeId(variation.link_shopee ?? item.link_shopee),
      shopee_url: variation.link_shopee ?? item.link_shopee,
      sort_order: index,
    };
  });
  if (variants.length) {
    const { error: insertError } = await database.from("product_variants").insert(variants);
    if (insertError) throw insertError;
    importedVariants += variants.length;
  }
  importedProducts += 1;
}
console.log(`SHOPEE_VARIANTS_OK produtos=${importedProducts} variacoes=${importedVariants} sem_produto=${unmatched}`);
