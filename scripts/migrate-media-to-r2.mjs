import fs from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

function loadEnv() {
  const values = {};
  const text = requireText;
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

const requireText = await fs.readFile(path.join(process.cwd(), ".env"), "utf8");
const env = loadEnv();
const required = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_BASE_URL"];
const missing = required.filter((key) => !env[key]);
if (missing.length) throw new Error(`Variáveis ausentes: ${missing.join(", ")}`);

const root = path.join(process.cwd(), "fotos-produtos-storage-20261213", "fotos");
const client = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
});

const contentTypes = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

async function walk(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(fullPath)));
    else if (contentTypes[path.extname(entry.name).toLowerCase()]) files.push(fullPath);
  }
  return files;
}

const files = await walk(root);
let completed = 0;
const concurrency = 8;
let cursor = 0;

async function worker() {
  while (true) {
    const index = cursor++;
    if (index >= files.length) return;
    const file = files[index];
    const relative = path.relative(root, file).split(path.sep).join("/");
    const key = `produtos/${relative}`;
    await client.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      Body: await fs.readFile(file),
      ContentType: contentTypes[path.extname(file).toLowerCase()],
      CacheControl: "public, max-age=31536000, immutable",
    }));
    completed += 1;
    if (completed % 25 === 0 || completed === files.length) console.log(`${completed}/${files.length}`);
  }
}

await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
console.log(`R2_UPLOAD_OK arquivos=${files.length}`);
