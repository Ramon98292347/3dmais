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
if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Preencha SUPABASE_SERVICE_ROLE_KEY no .env antes de executar.");
const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const source = JSON.parse(await fs.readFile("C:/Users/ramon/Downloads/produtos-rf.json", "utf8"));
const csv = parseCsv(await fs.readFile(path.join(root, "fotos-produtos-storage-20261213", "produtos-com-caminhos-storage.csv"), "utf8"));
const skuByShopeeId = new Map(csv.filter((row) => row.shopee_id && row.sku).map((row) => [String(row.shopee_id), row.sku]));
let updated = 0;
let unmatched = 0;
for (const item of source.produtos) {
  const match = item.link_shopee?.match(/\.(\d+)$/);
  const shopeeId = match?.[1] ?? null;
  const sku = shopeeId ? skuByShopeeId.get(shopeeId) : null;
  if (!sku) { unmatched += 1; console.warn(`SEM_MATCH ${item.nome}`); continue; }
  const { error } = await database.from("products").update({ price: Number(item.preco_a_partir_de), shopee_id: shopeeId, shopee_url: item.link_shopee }).eq("slug", slugify(sku));
  if (error) throw error;
  updated += 1;
}
console.log(`SHOPEE_SYNC_OK atualizados=${updated} sem_match=${unmatched}`);
