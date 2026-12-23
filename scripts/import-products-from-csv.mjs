import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const headers = rows.shift() ?? [];
  return rows.filter((item) => item.length === headers.length).map((item) => Object.fromEntries(headers.map((header, index) => [header, item[index]])));
}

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

function slugify(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 150) || "produto";
}

const root = process.cwd();
const env = loadEnv(await fs.readFile(path.join(root, ".env"), "utf8"));
const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const csv = parseCsv(await fs.readFile(path.join(root, "fotos-produtos-storage-20261213", "produtos-com-caminhos-storage.csv"), "utf8"));
const products = csv.filter((row) => row.sku?.trim() && row.nome?.trim());

const categoryNames = [...new Set(products.map((row) => row.categoria?.split("/").pop()?.trim()).filter(Boolean))];
const categoryRows = categoryNames.map((name, index) => ({ name, slug: slugify(name), sort_order: index, is_active: true }));
const { data: categories, error: categoryError } = await database.from("categories").upsert(categoryRows, { onConflict: "slug" }).select("id,slug");
if (categoryError) throw categoryError;
const categoryBySlug = new Map((categories ?? []).map((category) => [category.slug, category.id]));

const productRows = products.map((row) => {
  const description = row.descricao?.trim() ?? "";
  const categoryName = row.categoria?.split("/").pop()?.trim() || "Sem categoria";
  return {
    category_id: categoryBySlug.get(slugify(categoryName)),
    slug: slugify(row.sku.trim()),
    name: row.nome.trim(),
    short_description: description.replace(/\s+/g, " ").slice(0, 280),
    description,
    price: 99.99,
    compare_at_price: null,
    is_active: true,
    track_stock: false,
    stock_quantity: 0,
    low_stock_threshold: 3,
    is_featured: false,
    features: [],
    keywords: [],
  };
});
const { error: productError } = await database.from("products").upsert(productRows, { onConflict: "slug" });
if (productError) throw productError;
console.log(`PRODUCTS_IMPORT_OK produtos=${productRows.length} categorias=${categoryRows.length} preco=99.99`);
