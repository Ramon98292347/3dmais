# Criar3D.01

Catálogo online de produtos impressos em 3D, com painel administrativo para gerenciar categorias, produtos, personalizações e imagens. Os dados do catálogo são carregados diretamente do Supabase.

## Desenvolvimento local

Requer Node.js e npm.

```sh
npm install
npm run dev
```

Configure as variáveis do Supabase no arquivo `.env`:

```env
VITE_SUPABASE_URL=https://SEU_PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua_chave_publishable
VITE_SUPABASE_PROJECT_ID=seu_project_id
SUPABASE_URL=https://SEU_PROJETO.supabase.co
SUPABASE_PUBLISHABLE_KEY=sua_chave_publishable
```

Use somente a chave publishable no cliente. Nunca coloque chaves `service_role` ou `sb_secret` no frontend ou em arquivos versionados.

## Configuração do banco

Os scripts SQL estão em `supabase/`. Confira o banco existente antes de aplicar `catalog.sql`; em um projeto Supabase novo, aplique `catalog.sql`, `admin.sql`, `orders.sql` e `inventory.sql`, nessa ordem, no SQL Editor. Se o catálogo e o painel já estão configurados, aplique novamente `admin.sql`, depois `orders.sql` e `inventory.sql` para habilitar o histórico, o controle de estoque e as movimentações. O estoque não é exposto para visitantes da loja.

## Páginas NFC dos porta-canetas

Para ativar o módulo NFC, execute `supabase/nfc.sql` no SQL Editor do mesmo projeto Supabase, depois de `admin.sql`. O módulo cria as tabelas e funções de páginas personalizadas, mantém o código de edição armazenado somente como hash e não altera o checkout ou o webhook de pedidos.

- Painel: `/admin/nfc` (acesso de administrador)
- Página pública: `/p/CODIGO`
- Edição: `/p/CODIGO/editar`

As fotos e os vídeos são enviados diretamente para o S3 por URLs pré-assinadas. É possível selecionar várias fotos; a página pública alterna entre elas automaticamente a cada 10 segundos. Se houver vídeo, ele é exibido diretamente. Configure `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` e `S3_PUBLIC_BASE_URL` no ambiente do servidor. Nenhuma credencial S3 vai para o navegador.

Acesse `/admin` para criar a primeira conta administrativa. O cadastro inicial só aparece enquanto não houver administrador. Com a confirmação de e-mail habilitada, confirme o endereço e entre para concluir a ativação.

## Verificação

```sh
npx tsc --noEmit
npm run build
```
