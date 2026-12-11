# DocWallet escondido no MyDataMed (frente D, 11/12/2026)

Decisao do Henrique: quem paga o produto usa documentos/assinaturas por dentro,
sem marca DocWallet gritante, **com limites por plano do produto de origem**.

## Estado

- Esta PR e **aditiva e desligada por padrao** (`DOCWALLET_HIDDEN_ENABLED` != `true`
  = nenhuma chamada de rede, nenhuma mudanca de fluxo atual).
- O contrato de servico (API key por produto, webhook HMAC, quotas/mediacao) e da
  frente A no `docwallet-backend` e **ainda nao esta no main** na data desta PR.
  O cliente aqui e escrito contra o contrato proposto abaixo — nao esta live.
- Assinatura hoje no backend: texto canonico; PDF real depende da frente A/B.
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
A quota e imposta no backend DocWallet (fonte da verdade); o cliente so pre-checa.

## Contrato proposto (frente A)

```
POST /api/service/v1/documents        Authorization: Bearer <DOCWALLET_API_KEY do mydatamed>
                                      X-DocWallet-Product: mydatamed
                                      Idempotency-Key: <produto>:<external_ref>
  { external_ref, title, kind, content_text|null, file_base64|null,
    parties[{name,email,role?}], signature_mode: electronic|icp,
    workspace_ref, user_ref, plan_code }
  -> 201 { document:{id,status}, signature:{id,status} } | 402 quota_exceeded
GET  /api/service/v1/documents/:id    -> status + evidencias
GET  /api/service/v1/usage?workspace_ref=&period=YYYY-MM -> uso x limites
Webhook -> POST <produto>/api/docwallet/webhook (ou equivalente)
  header x-docwallet-signature: t=<unix>,v1=<HMAC-SHA256 de t.rawBody>
  eventos: signature.completed | signature.declined | signature.expired | document.created
```

## Envs novas (so nomes; valores fora do repo)

- `DOCWALLET_HIDDEN_ENABLED` (server; default desligado)
- `DOCWALLET_BASE_URL`, `DOCWALLET_API_KEY`, `DOCWALLET_WEBHOOK_SECRET` (server-only)
- Flag de UI quando houver: ver `.env.example` (prefixo publico, so liga a tela).

## Checklist Henrique / ordem de ligacao

1. Frente A entrega API keys + webhook + quotas no docwallet-backend (draft -> review).
2. Emitir a chave do produto `mydatamed` e o segredo de webhook; cadastrar nos dois lados.
3. Ligar `DOCWALLET_HIDDEN_ENABLED=true` primeiro em staging/preview, 1 workspace piloto.
4. Testar: documento eletronico, ICP (1 assinatura real), webhook, estouro de quota.
5. So depois ligar em producao e anunciar dentro do produto (sem prometer PDF real
   enquanto a frente A/B nao entregar).

## Especifico MyDataMed

- Fluxo vivo (PR #26, login compartilhado em `src/lib/docwallet.ts`) **intocado**;
  `resolveDocWalletTransport()` e o passo 1 da migracao p/ API key, com fallback.
- Atencao: hoje a franquia e da conta de servico unica (Pro 10 / Equipe 40 no total);
  com API key + quota por workspace, o teto passa a ser por profissional — exposicao
  total maior, por isso quota no backend e aviso em 80% sao pre-requisito p/ ligar.
- Receita de controlado (Portaria 344/98) segue a regra atual ate assinatura ICP real
  testada ponta a ponta; nada muda nesta PR. LGPD: documento de saude e dado sensivel;
  so atravessa o documento a assinar, nunca prontuario.

