# DocWallet escondido no MyDataMed (frente D, 11/12/2026)

Decisao do Henrique: quem paga o produto usa documentos/assinaturas por dentro,
sem marca DocWallet gritante, **com limites por plano do produto de origem**.

## Estado

- Esta PR e **aditiva e desligada por padrao** (`DOCWALLET_HIDDEN_ENABLED` != `true`
  = nenhuma chamada de rede, nenhuma mudanca de fluxo atual).
- Contrato reconciliado (rodada 2) com a PR draft docwallet-backend #41
  (ainda nao mergeada/live; flag backend desligada). Ver contrato real abaixo.
- Assinatura: texto canonico ou PDF real (pdf_base64) no backend #41.
- Casos de uso: receita/atestado/termo de consentimento/contrato da clinica.

## Limites propostos por plano (mensal, por workspace)

| Plano | Preco/mes | Docs ativos | Assin. eletronicas | Assin. ICP | Custo Lacuna max (R$ 0,50/ICP) | % do preco |
|---|---|---|---|---|---|---|
| free | R$ 0 | 50 | 5 | 0 | R$ 0.00 | — |
| start | R$ 129 | 100 | 20 | 5 | R$ 2.50 | 1.9% |
| pro | R$ 199 | 500 | 60 | 15 | R$ 7.50 | 3.8% |
| clinic | R$ 399 | 2000 | 200 | 40 | R$ 20.00 | 5.0% |

Justificativa: assinatura eletronica tem custo marginal ~zero (OTP/e-mail); o custo
variavel real e ICP/Lacuna. Teto de ICP dimensionado para o custo maximo ficar
entre ~1,5% e ~5% do preco do plano (feature escondida, nao e o produto principal;
no DocWallet standalone a franquia chega a 10-15%). Excedente: pacote +10 ICP
R$ 9,90 (preco ja existente no DocWallet) ou upgrade de plano. Aviso em 80%.
Pre-checagem local por plano; backend #41 impoe teto agregado da conta (ver pendencia).


## Contrato REAL (docwallet-backend PR #41, dw_service_api.py) — rodada 2

Reconciliado em 11/12/2026 contra a branch `draft/docwallet-tinindo-backend-p0p1`.
Backend nasce com `DOCWALLET_SERVICE_API_ENABLED=false` (rotas 404, nenhuma
tabela criada). Cliente segue desligado por `DOCWALLET_HIDDEN_ENABLED`.

```
Auth: Authorization: Bearer dwsk_<prefix>.<segredo>  (escopos por chave:
  documents:write/read, signatures:write/read, usage:write/read)
  NAO existe X-DocWallet-Product — produto vem da conta da chave.

POST /api/service/v1/documents   (documents:write)  SO guarda, nao assina
  { title, content_text XOR pdf_base64, filename?, external_ref? }
  -> 201 { success, document:{id,title,filename,sha256,sizeBytes,externalRef} }
GET  /api/service/v1/documents/:id        (documents:read; sem lista)
POST /api/service/v1/signatures  (signatures:write; /contracts e alias)
  { title, content XOR pdf_base64, filename?,
    parties[{name,email?,phone?}], signature_mode: electronic|icp }
  -> 201 { success, signature:{id,title,status,mode,source,parties[{id,name,email,url}]} }
GET  /api/service/v1/signatures/:id       (signatures:read)
GET  /api/service/v1/usage                (usage:read; SEM query, periodo corrente)
  -> { success, product, originPlan, period, usage:{documents,signatures,icp,whatsapp}, quotas }
POST /api/service/v1/usage/events         (usage:write) { kind, n? }

Erros: 404 flag backend off | 401 chave invalida/expirada | 403 escopo/conta
  inativa | 402 {code:"service_quota",limit:{kind,limit,used}} |
  409 Idempotency-Key com outro payload | 400 validacao | 413 >25MB (doc)
Idempotencia: header Idempotency-Key (<=180, por conta, SEM separar rota no
  backend; cliente usa "<produto>:document|signature:<externalRef>").
  Replay mesmo payload = resposta gravada (201); payload diferente = 409.
Quota: por CONTA de servico e mes (documents/signatures/icp/whatsapp),
  defaults por origin_plan (free/pro/team/plus/business/partner) com override
  `quotas` no provisionamento. NAO e por workspace nem por plan_code do
  payload (campos kind/file_base64/workspace_ref/user_ref/plan_code do
  contrato proposto sao ignorados pelo backend e nao sao mais enviados).
Webhook: SOMENTE signature.completed (sem declined/expired/document.created)
  POST <webhook_url da conta>  headers X-DocWallet-Signature: t=<unix>,v1=<HMAC
  de "t.rawBody"> (janela 300s), X-DocWallet-Event-Id
  payload { eventId:"signature.completed:<id>", type, product,
            signature:{id,title,status,finalHash,completedAt} } (sem external_ref)
  Retry/backoff via cron `flask service-webhooks`; receptor dedup por eventId
  e responde 2xx. Segredo derivado no backend, entregue 1x na criacao da conta.
```

### Divergencias proposto (frente D) x real (#41) corrigidas no cliente
1. Uma chamada documento+assinatura -> duas chamadas separadas.
2. `file_base64` -> `pdf_base64`; texto de assinatura e `content`, nao `content_text`.
3. Header `X-DocWallet-Product` removido; chave e `dwsk_...` com escopos.
4. `402 quota_exceeded` -> `402 code:"service_quota"` (+ `limit`).
5. Usage com `?workspace_ref=&period=` -> sem query, agregado da conta.
6. Webhook 4 eventos + external_ref -> so `signature.completed` + `eventId`.
7. Quota por workspace/plano -> quota agregada da conta (ver pendencia abaixo).

### Pendencia estrutural antes de ligar (decisao Henrique/frente A)
Os limites por plano/workspace da tabela acima NAO sao impostos pelo backend
#41: uma conta por produto = teto unico agregado. Opcoes: (a) provisionar
1 conta+chave por workspace com `quotas` do plano; (b) backend ganhar
workspace_ref na medicao; (c) aceitar teto agregado + pre-checagem local.
Sem isso, nao ligar em producao com promessa de franquia por workspace.
Tambem confirmar: `signature_mode:"icp"` no backend hoje so mede quota ICP;
a assinatura ICP/Lacuna de fato depende do fluxo do dono — nao prometer ICP
ao cliente final sem teste ponta a ponta.


## Envs novas (so nomes; valores fora do repo)

- `DOCWALLET_HIDDEN_ENABLED` (server; default desligado)
- `DOCWALLET_BASE_URL`, `DOCWALLET_API_KEY`, `DOCWALLET_WEBHOOK_SECRET` (server-only)
- Flag de UI quando houver: ver `.env.example` (prefixo publico, so liga a tela).

## Checklist Henrique / ordem de ligacao

1. Merge/deploy da PR #41 do docwallet-backend + resolver quota por workspace (abaixo).
2. Emitir a chave do produto `mydatamed` e o segredo de webhook; cadastrar nos dois lados.
3. Ligar `DOCWALLET_HIDDEN_ENABLED=true` primeiro em staging/preview, 1 workspace piloto.
4. Testar: documento eletronico, ICP (1 assinatura real), webhook, estouro de quota.
5. So depois ligar em producao e anunciar dentro do produto (PDF real so apos
   teste ponta a ponta; ICP idem).

## Especifico MyDataMed

- Fluxo vivo (PR #26, login compartilhado em `src/lib/docwallet.ts`) **intocado**;
  `resolveDocWalletTransport()` e o passo 1 da migracao p/ API key, com fallback.
- Atencao: hoje a franquia e da conta de servico unica (Pro 10 / Equipe 40 no total);
  com API key, o backend #41 so impoe teto agregado da conta — exposicao
  total maior, por isso quota no backend e aviso em 80% sao pre-requisito p/ ligar.
- Receita de controlado (Portaria 344/98) segue a regra atual ate assinatura ICP real
  testada ponta a ponta; nada muda nesta PR. LGPD: documento de saude e dado sensivel;
  so atravessa o documento a assinar, nunca prontuario.

## Rodada 3 (11/12/2026) — contrato novo do backend #41 (frente A em paralelo)

- `POST /api/service/v1/documents` e `/signatures` agora enviam
  `workspace_ref` (prefixado pelo produto, derivado SO da sessao no
  servidor — id interno, sem PII) e `workspace_limits`
  `{documents, electronic_signatures, icp_signatures}` derivados da tabela
  do plano de origem resolvido no servidor. Browser nunca manda
  workspace/limites (campos do corpo sao ignorados/nao lidos).
- `402 service_quota` novo `{scope:"workspace"|"account", metric, limit,
  used, workspace_ref, period}`: cliente expoe `quota` e mensagem clara
  (workspace = franquia do plano acabou, upgrade/proximo mes; account =
  limite geral do servico, suporte/proximo periodo). Formato legado
  `limit{kind}` continua aceito na leitura.
- `GET /api/service/v1/usage?workspace_ref=&period=YYYY-MM` (sem
  workspace = agregado da conta).
- `signature_mode:"icp"` exige `pdf_base64`: recusado localmente (UI +
  servidor + nucleo) sem rede; texto so na eletronica.
- Webhook: so `signature.completed`, HMAC `t.rawBody`
  (`X-DocWallet-Signature`), `X-DocWallet-Event-Id` conferido com o
  payload, dedupe persistente por eventId (insert unique; replay = 200
  sem reprocessar; store indisponivel = 503 p/ retry, nunca 200 sem
  dedupe). Tabela SQL incluida na PR, NAO aplicada.
- Flags seguem DESLIGADAS; nada mergeado/publicado nesta rodada. Ordem de
  merge: #41 -> rebase #40 -> #31 -> #32 -> escondidos. Flags/chaves/SQL
  so pos merge+deploy+staging (1 workspace piloto, teste real completo).

- MyDataMed: workspace = profissional (`mydatamed:<id interno>`), plano
  free/start/pro/clinic da tabela. Dedupe em `docwallet_hidden_events`
  (SQL atualizado, nao aplicado).

## Rota de criacao server-side (11/12, fecha o bloqueio da #33)

- `POST /api/docwallet/documents` (guarda documento) e
  `POST /api/docwallet/signatures` (pedido de assinatura), rotas finas
  sobre `src/lib/docwallet-create.ts` (handler testavel) +
  `src/lib/docwallet-session.ts` (sessao real).
- Flag OFF (default): 503 imediato, sem sessao/banco/rede; fallback
  `service_login` (PR #26, botao Assinar com DocWallet + bloqueio tarja
  preta 409->ClickSign) intacto.
- Profissional = cookie de sessao do portal (`getProfessionalFromSession`,
  padrao de `/api/consultations`); plano =
  `professional_commercial_subscriptions.plan_code` (fonte do
  staff-context), sem assinatura/codigo desconhecido = `free`.
  `workspace_ref`/`workspace_limits` derivados da sessao; campos
  workspace/plano/limites do corpo sao ignorados (teste com corpo
  malicioso). Sem sessao = 401.
- Validacao: `externalRef`/`title` obrigatorios com teto, exatamente um de
  `contentText`/`pdfBase64` (PDF com cabecalho `%PDF-`, ate 25MB),
  `parties` 1-10 com nome/e-mail valido, ICP exige PDF (400
  `icp_requires_pdf`, sem rede). `externalRef` prefixado com o id do
  profissional p/ Idempotency-Key unica por workspace.
- Erros: 402 `quota_exceeded` com `quota`+mensagem do backend, 400
  validacao, 409 idempotencia, 503 flag/config, 502 upstream sem detalhe.
- Testes: `node --test src/lib/docwallet-create.test.ts
  src/lib/docwallet-service.test.ts` 16/16 (flag off, sem sessao, corpo
  malicioso ignorado, sucesso mock documento+assinatura, quota, ICP).
- Ativar continua exigindo: merge/deploy backend #41, chave+webhook,
  SQL dedupe aplicado, staging 1 piloto + teste real (incl. Gabriela).
  UI `/documentos` ainda nao chama a rota (proximo passo, pos-flag).
