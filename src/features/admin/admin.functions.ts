import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const uploadInput = z.object({
  accessToken: z.string().min(20),
  productId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(180),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  size: z.number().int().positive().max(5 * 1024 * 1024),
});

export const createAdminProductImageUpload = createServerFn({ method: "POST" })
  .validator((input: unknown) => uploadInput.parse(input))
  .handler(async ({ data }) => {
    const { createClient } = await import("@supabase/supabase-js");
    const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
    const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");
    const supabaseUrl = process.env["SUPABASE_URL"];
    const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
    const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    if (!supabaseUrl || !publishableKey || !serviceRoleKey) throw new Error("Supabase não está configurado no servidor.");

    const userClient = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: `Bearer ${data.accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(data.accessToken);
    if (userError || !userData.user) throw new Error("Sessão administrativa inválida.");

    const adminClient = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: admin, error: adminError } = await adminClient
      .from("catalog_admins")
      .select("user_id")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (adminError || !admin) throw new Error("Acesso administrativo necessário.");

    const endpoint = process.env["S3_ENDPOINT"];
    const region = process.env["S3_REGION"];
    const bucket = process.env["S3_BUCKET"];
    const accessKeyId = process.env["S3_ACCESS_KEY_ID"];
    const secretAccessKey = process.env["S3_SECRET_ACCESS_KEY"];
    const publicBaseUrl = process.env["S3_PUBLIC_BASE_URL"]?.replace(/\/$/, "");
    if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey || !publicBaseUrl) {
      throw new Error("O armazenamento R2 ainda não está configurado no servidor.");
    }
    const extension = data.fileName.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const key = `produtos/${data.productId}/galeria/${crypto.randomUUID()}.${extension}`;
    const client = new S3Client({ endpoint, region, forcePathStyle: true, credentials: { accessKeyId, secretAccessKey } });
    const command = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: data.contentType, CacheControl: "public, max-age=31536000, immutable" });
    return { uploadUrl: await getSignedUrl(client, command, { expiresIn: 900 }), publicUrl: `${publicBaseUrl}/${key}` };
  });
