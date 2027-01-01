import { supabaseAdmin } from "@/integrations/supabase/client.server";

const provider = "melhor_envio";

export function melhorEnvioBaseUrl() {
  return process.env["MELHOR_ENVIO_ENVIRONMENT"]?.trim().toLowerCase() === "sandbox"
    ? "https://sandbox.melhorenvio.com.br"
    : "https://melhorenvio.com.br";
}

function redirectUri() {
  return (process.env["MELHOR_ENVIO_REDIRECT_URI"]?.trim() || "https://3dmais.vercel.app/api/melhor-envio/callback").replace(/\/$/, "");
}

function userAgent() {
  return `Criar3D Loja Online (${process.env["MELHOR_ENVIO_CONTACT_EMAIL"]?.trim() || "ramon98292347.rr@gmail.com"})`;
}

async function saveTokens(tokens: { access_token: string; refresh_token?: string; expires_in?: number }) {
  const expiresAt = new Date(Date.now() + Math.max(Number(tokens.expires_in ?? 2_592_000) - 60, 60) * 1000).toISOString();
  const { error } = await (supabaseAdmin as any).from("integration_tokens").upsert({
    provider,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token ?? null,
    expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Não foi possível salvar a autorização do Melhor Envio: ${error.message}`);
  return tokens.access_token;
}

export async function exchangeAuthorizationCode(code: string) {
  const clientId = process.env["MELHOR_ENVIO_CLIENT_ID"]?.trim();
  const clientSecret = process.env["MELHOR_ENVIO_CLIENT_SECRET"]?.trim();
  if (!clientId || !clientSecret) throw new Error("MELHOR_ENVIO_CLIENT_ID e MELHOR_ENVIO_CLIENT_SECRET não configurados.");
  const response = await fetch(`${melhorEnvioBaseUrl()}/oauth/token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": userAgent() },
    body: JSON.stringify({ grant_type: "authorization_code", client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri(), code }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Melhor Envio recusou a autorização (${response.status}).`);
  const tokens = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!tokens.access_token) throw new Error("O Melhor Envio não retornou access_token.");
  return saveTokens({ access_token: tokens.access_token, refresh_token: tokens.refresh_token, expires_in: tokens.expires_in });
}

async function refreshAccessToken(refreshToken: string) {
  const clientId = process.env["MELHOR_ENVIO_CLIENT_ID"]?.trim();
  const clientSecret = process.env["MELHOR_ENVIO_CLIENT_SECRET"]?.trim();
  if (!clientId || !clientSecret) return null;
  const response = await fetch(`${melhorEnvioBaseUrl()}/oauth/token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": userAgent() },
    body: JSON.stringify({ grant_type: "refresh_token", client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return null;
  const tokens = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number };
  return tokens.access_token ? saveTokens({ access_token: tokens.access_token, refresh_token: tokens.refresh_token ?? refreshToken, expires_in: tokens.expires_in }) : null;
}

export async function getMelhorEnvioAccessToken() {
  const { data, error } = await (supabaseAdmin as any).from("integration_tokens").select("access_token, refresh_token, expires_at").eq("provider", provider).maybeSingle();
  if (!error && data) {
    if (!data.expires_at || new Date(data.expires_at).getTime() > Date.now() + 60_000) return data.access_token as string;
    return data.refresh_token ? refreshAccessToken(data.refresh_token as string) : null;
  }
  if (error && error.code !== "42P01") throw new Error(`Não foi possível consultar o token do Melhor Envio: ${error.message}`);
  if (process.env["MELHOR_ENVIO_ENVIRONMENT"]?.trim().toLowerCase() === "sandbox") return null;
  const legacy = process.env["MELHOR_ENVIO_TOKEN"]?.trim().replace(/^Bearer\s+/i, "").replace(/\s+/g, "");
  return legacy || null;
}

export { redirectUri, userAgent };
