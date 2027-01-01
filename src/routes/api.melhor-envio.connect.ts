import { createFileRoute } from "@tanstack/react-router";
import { melhorEnvioBaseUrl, redirectUri } from "@/features/checkout/melhorEnvio.server";

export const Route = createFileRoute("/api/melhor-envio/connect")({
  server: {
    handlers: {
      GET: async () => {
        const clientId = process.env["MELHOR_ENVIO_CLIENT_ID"]?.trim();
        if (!clientId) return new Response("MELHOR_ENVIO_CLIENT_ID não configurado.", { status: 503 });
        const url = new URL(`${melhorEnvioBaseUrl()}/oauth/authorize`);
        url.searchParams.set("client_id", clientId);
        url.searchParams.set("redirect_uri", redirectUri());
        url.searchParams.set("response_type", "code");
        url.searchParams.set("scope", "shipping-calculate shipping-companies");
        return Response.redirect(url.toString(), 302);
      },
    },
  },
});
