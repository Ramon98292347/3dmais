import { createFileRoute } from "@tanstack/react-router";
import { exchangeAuthorizationCode } from "@/features/checkout/melhorEnvio.server";

export const Route = createFileRoute("/api/melhor-envio/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const error = url.searchParams.get("error");
        if (error) return new Response(`Autorização cancelada: ${error}`, { status: 400, headers: { "content-type": "text/plain; charset=utf-8" } });
        const code = url.searchParams.get("code");
        if (!code) return new Response("Código de autorização não recebido.", { status: 400 });
        try {
          await exchangeAuthorizationCode(code);
          return new Response("Melhor Envio conectado com sucesso. Você já pode voltar para a loja.", { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } });
        } catch (error) {
          console.error("Falha na autorização do Melhor Envio.", error);
          return new Response(error instanceof Error ? error.message : "Não foi possível conectar o Melhor Envio.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } });
        }
      },
    },
  },
});
