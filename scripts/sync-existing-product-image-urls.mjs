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

function envFile(text) {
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

function publicUrl(base, key) {
  return `${base.replace(/\/$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

const env = envFile(await fs.readFile(path.join(process.cwd(), ".env"), "utf8"));
const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const csv = parseCsv(await fs.readFile(path.join(process.cwd(), "fotos-produtos-storage-20261213", "produtos-com-caminhos-storage.csv"), "utf8"));
const byName = new Map(csv.filter((row) => row.nome).map((row) => [row.nome.trim(), row]));
const { data: products, error: productsError } = await database.from("products").select("id,name");
if (productsError) throw productsError;

let updated = 0;
let skipped = 0;
for (const product of products ?? []) {
  const source = byName.get(product.name.trim());
  if (!source?.fotos_storage) { skipped += 1; continue; }
  const paths = source.fotos_storage.split("|").map((value) => value.trim()).filter(Boolean);
  const images = paths.map((sourcePath, index) => {
    const relative = sourcePath.replace(/^fotos\//, "");
    return { product_id: product.id, url: publicUrl(env.S3_PUBLIC_BASE_URL, `produtos/${relative}`), alt: product.name, sort_order: index, is_cover: index === 0 };
  }).slice(0, 10);
  const { error: deleteError } = await database.from("product_images").delete().eq("product_id", product.id);
  if (deleteError) throw deleteError;
  const { error: insertError } = await database.from("product_images").insert(images);
  if (insertError) throw insertError;
  updated += 1;
  console.log(`ATUALIZADO ${updated}: ${product.name}`);
}
console.log(`SYNC_OK atualizados=${updated} sem_correspondencia=${skipped}`);
