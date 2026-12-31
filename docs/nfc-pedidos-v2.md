# RF Tecnologia — NFC + QR Code e acompanhamento de pedidos

## Funcionalidade
- Painel existente **/admin**, histórico de pedidos: "Copiar link de acompanhamento" emite um link individual e revoga eventual link anterior. O cliente vê itens, pagamento (status somente) e etapas recebido → produção → pronto → concluído, sem endereço, telefone, IDs de pagamento ou notas internas. Não confirma entrega de transportadora.
- "Gerar NFC para este pedido" abre **/admin/nfc** com o pedido vinculado. Emite 1 a 50 peças, cada uma com um endereço permanente, QR Code PNG (gerado localmente) e código de ativação único. Não imprime o código de ativação no NFC nem no QR; entregue-o separadamente ao comprador.
- **/p/CODIGO**: primeira visita mostra ativação. Na própria página do cliente aparecem os botões **Cadastrar fotos e vídeos** e **Privacidade e senha**. Eles levam diretamente à seção desejada após validar a senha de edição (ou o código de ativação na primeira visita). O proprietário escolhe público ou privado, cadastra uma senha de visualização distinta, edita textos e mídias e publica. Em página já pública, novos arquivos ficam visíveis imediatamente: salve a privacidade antes de enviar arquivos que deseja manter privados.
- Conteúdo privado: o servidor verifica a senha antes de retornar dados ou links temporários de mídia. Links de mídia assinados são válidos por cinco minutos e podem ser compartilhados nesse intervalo; baixar/copiar um arquivo por alguém autorizado não é impedido. A pessoa pode atualizar, remover e despublicar.
- O código de acompanhamento é uma chave de acesso: enviar somente ao comprador. O fragmento da URL não é enviado ao servidor na navegação.
- A recuperação do acesso despublica a homenagem e invalida a senha de edição. Só reemitir código depois de confirmar que o solicitante é o comprador original.

## Implantação em base de teste
1. Use a branch de revisão. Instale `npm ci`; execute `npm run test:nfc`, `npm test` e `npm run build`.
2. No Supabase de teste, aplique `catalog.sql`, `admin.sql`, `orders.sql`, `payments.sql`, `nfc.sql` se ainda não estiverem aplicados. Execute `supabase/nfc-v2.sql` **depois** dos anteriores; migração incremental, não apaga pedidos e páginas. Esta mudança revoga as RPCs antigas que contornariam a privacidade. Coordene a atualização de frontend e migração juntas, pois o frontend antigo deixa de emitir/ler NFC usando as RPCs revogadas.
3. No Cloudflare R2, crie um **bucket privado exclusivo**, ex.: `rf-nfc-privado`. Não habilite r2.dev, domínio público ou acesso público. Crie credencial Object Read & Write limitada a esse bucket. O bucket de fotos do catálogo permanece intacto. No CORS do bucket autorize somente a origem HTTPS da loja (e localhost em bucket de desenvolvimento):
```json
[{"AllowedOrigins":["https://SEU-DOMINIO"],"AllowedMethods":["PUT","GET","HEAD"],"AllowedHeaders":["Content-Type","Content-Length","If-None-Match"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":600}]
```
4. No ambiente server-side da hospedagem configure `NFC_S3_BUCKET`, `NFC_S3_ACCESS_KEY_ID`, `NFC_S3_SECRET_ACCESS_KEY`. Usa o `S3_ENDPOINT` e `S3_REGION` já existentes (Cloudflare R2, region auto) e a credencial Supabase service_role já existente. NUNCA prefixe chaves secretas com VITE_. Confira se o bucket privado não é igual ao bucket público.
5. Em dev, rode `npm run dev` e abra o endereço que o terminal mostrar. Entre em /admin com SUA conta administrativa; use apenas dados de teste.
6. Valide emissão com dois itens, ativação independente, público, privado (senha errada/certa), upload foto e vídeo, exclusão, cambio de privacidade, QR Code, link de acompanhamento e revogação. Aplique em produção só depois de conferir e aprovar; nenhuma migração no banco vivo foi executada.

## Legado
Páginas anteriores mantêm código de edição e visibilidade pública; a senha não pode proteger arquivos que estavam no bucket público. O sistema **bloqueia** privatização se houver referência legada. Migre cópias autorizadas ao bucket privado e retire as referências/URLs antigas sob revisão antes de marcar páginas antigas como privadas. Não apague o bucket público nem mova mídia de catálogo. O novo fluxo não emite mídia pública permanente.
A migração cria uma tabela de reservas de upload para vincular a chave à página e validar tamanho e tipo após envio; reserve uma rotina de limpeza de objetos órfãos/expirados, sem deletar mídia referenciada. O limite padrão é 10 mídias, fotos até 10 MB e vídeos até 50 MB.

## Prévia local (sem nenhuma credencial real)
Execute `npm ci` e `npm run demo:nfc`. O terminal exibe os endereços locais exclusivos para painel, pedido, homenagem pública, homenagem privada e ativação. Painel demonstrativo: http://127.0.0.1:5174/admin/nfc, usuário `demo@rf.local`, senha `Demo123456`. A senha de visualização da homenagem de demonstração é `DemoVer2027`. Este script inicia um banco PGlite fictício e endpoints de demo, exclusivamente em localhost; não processa pagamentos nem faz uploads no R2. Os dados são descartados ao encerrar. O fluxo R2 exige o ambiente de teste descrito acima.
