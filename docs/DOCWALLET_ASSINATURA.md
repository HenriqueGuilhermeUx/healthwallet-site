# Assinatura via DocWallet — MyDataMed

> Status: implementação pronta em branch, sem merge. Última revisão: 08/12/2026 (correção do status do ICP — ver item 2, "Por que o ClickSign continua").
> Repos: `healthwallet-site` (este) + `docwallet` (frontend) + `docwallet-backend` (API Flask).

## O que é

O MyDataMed passa a oferecer, além do ClickSign, a assinatura eletrônica
do DocWallet — a mesma API que o app DocWallet usa. O médico escolhe o
provedor ao enviar a receita:

| | DocWallet (novo) | ClickSign (existente) |
|---|---|---|
| Tipo | Eletrônica com evidências (CPF, OTP e-mail, desenho, geo, fingerprint, IP) | Qualificada ICP-Brasil (`digital_certificate`) |
| Documento | Texto canônico + PDF amarrado por SHA-256 | PDF enviado ao ClickSign |
| Onde assina | `docwallet.netlify.app/sign/<code>` | Widget ClickSign no portal |
| PDF carimbado de volta | Não — a prova é o evidence JSON (hashes + eventos) | Sim (`signed_file_url`) |
| Controlados (tarja preta) | **Não usar** | **Obrigatório** |

## Por que o ClickSign continua (decisão registrada)

1. A própria evidência do DocWallet diz: *"Assinatura eletrônica com
   evidências digitais DocWallet. Não é assinatura qualificada ICP-Brasil,
   salvo quando assinada por provider ICP-Brasil habilitado."*
   (`dw_sign.py`, `build_evidence`, `legal_note`).
2. O ICP-Brasil do DocWallet **está habilitado em produção** — verificado
   ao vivo em 08/12/2026: `GET /api/icp-signature/config` retorna
   `{"enabled":true,"configured":true,"provider":"lacuna","mode":"external_provider"}`.
   O default do repo é desligado (`.env.example` traz
   `ICP_SIGNATURE_ENABLED=false`, `ICP_SIGNATURE_PROVIDER=pending_provider`),
   mas a produção liga via env vars do painel do Render (`sync:false` em
   `render.yaml`). Correção de 08/12/2026: a versão anterior deste doc dizia
   que o ICP estava desligado — estava errada.
   Mesmo com o ICP ligado, o bloqueio de controlados **continua**: (a) o
   adaptador ICP (`dw_icp_signature.py`, `build_text_pdf`) regenera um PDF
   de texto puro a partir de `title + contract_content` — não assina o PDF
   enviado da receita; (b) não há integração SNCR em nenhum repo. Ou seja:
   ICP habilitado resolve a qualificação, mas não resolve o artefato
   assinado nem o controlado.
3. Receita de controlado (Portaria 344/98) exige assinatura qualificada
   ICP-Brasil e, pela RDC 1.000/2025, integração ao SNCR. Antimicrobiano
   e receita comum aceitam assinatura eletrônica avançada (Lei 14.063/2020).
4. A rota `send-docwallet` bloqueia tarja preta / tipo_receita de controle
   com 409 e orienta o uso do ClickSign. A UI sempre mostra os dois botões.
   Bloqueio fail-safe (`requiresQualifiedSignature`, 08/12/2026): não
   depende só de "preta"/"control" — o catálogo não tem lista canônica.
   Bloqueia quando: `regime_controlado = true`; tarja/tipo com marcador
   de controle (preta, control*, psicotro*, entorpec*, anabol*, 344,
   especial, listas A1–C5 da Portaria 344); tarja/tipo com valor
   desconhecido (fora da lista segura); tarja e tipo ausentes sem outro
   sinal (`regime_controlado` nulo); ou medicamento sem cadastro. Libera:
   tarja sem_tarja/vermelha/amarela e tipo comum/simples/branca/
   antimicrobiano/antibiotico; `regime_controlado = false` explícito
   classifica como não controlado mesmo sem tarja/tipo. Todo bloqueio é
   registrado em `docwallet_signature_events` (`blocked_controlled`, com
   tarja/tipo/regime) e no log do servidor, e nunca é beco sem saída —
   o médico assina a mesma receita via ClickSign.

**Quando reavaliar:** o ICP já está ligado (ver item 2 acima) — isso, por
si só, não basta. O bloqueio só pode ser revisto quando (a) o adaptador
ICP passar a aceitar e assinar o PDF enviado da receita (hoje ele
regenera um PDF de texto puro) e (b) houver integração SNCR (RDC
1.000/2025). Cumpridos (a) e (b), o fluxo ICP do DocWallet
(`POST /api/signatures/:id/icp/prepare`) pode ser plugado e o bloqueio
reavaliado.

## Arquitetura

```
Portal (Next.js) ── POST /api/prescriptions/[id]/send-docwallet
  1. carrega receita + itens + médico/paciente (Supabase)
  2. bloqueia controlado (409 -> ClickSign)
  3. gera o PDF (mesmo renderReceitaPdf da rota ClickSign)
  4. SHA-256 do PDF + texto canônico -> POST /api/signatures/request
       (DocWallet backend, auth = sessão da conta de serviço)
  5. sobe o PDF p/ bucket `prescriptions` (ainda sem assinatura)
  6. receita: status=aguardando_assinatura, signature_provider=docwallet,
     docwallet_request_id/party_code/sign_url/content_hash
  7. evento em docwallet_signature_events

Médico abre o link DocWallet e assina (CPF + OTP + desenho + evidências).

Portal ── POST /api/prescriptions/[id]/docwallet-status  (polling do front)
  - GET /api/signatures/:id no DocWallet
  - completed -> finaliza como o webhook ClickSign: status=assinada,
    pdf_final_path, received_documents (provider DocWallet, sem CPF/IP),
    notificação + e-mail; evento 'completed' na auditoria.
  - canceled -> status=cancelada.
```

O DocWallet **não** tem webhook para o MyDataMed, por isso a
sincronização é por polling do front (a página da receita já faz polling
de 5s via `getPrescription`; o patch adiciona a chamada de sync).
Se o backend DocWallet ganhar webhook, `finalizeSigned()` em
`docwallet-status/route.ts` já está isolada para virar o handler.

## API DocWallet usada (verificada no código)

Base: `https://docwallet-backend.onrender.com` (Render; `/api/health`
responde `{"status":"online","database":"connected",...}`).

| Endpoint | Auth | Uso |
|---|---|---|
| `POST /api/auth/login` | — | Sessão da conta de serviço (`{email, password}` → `session`) |
| `POST /api/signatures/request` | Bearer session | `{title, contract_content, parties:[{name,email,phone}]}` → `{request:{id, content_hash, parties:[{id, code, url}]}}` |
| `GET /api/signatures/:id` | Bearer session | Status + progresso (`signed_count/total_parties/progress_percent`) |
| `GET /api/signatures/:id/evidence` | Bearer session | Evidence v1.2 (hashes, partes, eventos, `legal_note`) |
| `POST /api/signatures/:id/cancel` | Bearer session | Cancela o request |
| `GET /api/icp-signature/config` | pública | `{enabled, configured, provider, mode}` |
| `GET /api/health` | pública | `{status, database, network}` |

Assinatura pública: `GET /api/sign/:code`, `POST /api/sign/:code/accept`
com evidências; OTP por e-mail em `/api/sign/:code/identity/email-otp/*`.
Link que o médico abre: `https://docwallet.netlify.app/sign/<code>`.

**Franquia:** o backend consome a franquia do plano do usuário que cria
o request (`dw_plans.consume(user_id, 'signatures')`). A conta de serviço
precisa estar num plano DocWallet com franquia (Pro 10 / Equipe 40,
segundo o commit recente do repo docwallet) — confirmar antes do piloto.

## Variáveis de ambiente (server-only)

```bash
# DocWallet — assinatura eletrônica (ver .env.example)
DOCWALLET_API_URL=https://docwallet-backend.onrender.com
DOCWALLET_PUBLIC_URL=https://docwallet.netlify.app
DOCWALLET_AUTH_MODE=service_login   # service_login | bridge
DOCWALLET_SERVICE_EMAIL=            # conta de serviço DocWallet
DOCWALLET_SERVICE_PASSWORD=         # idem — só no Render, nunca no repo
# DOCWALLET_BRIDGE_SECRET=         # só quando o bridge existir (ver §5)
# DOCWALLET_TIMEOUT_MS=15000
```

## Caminho fácil — staging com a conta que o Henrique já tem (menor trabalho)

Decisão de 08/12/2026: para o Henrique ter o menor trabalho possível,
não se cria conta nova nem se mexe no backend DocWallet agora.

| Fase | Conta DocWallet | O que muda |
|---|---|---|
| **Staging / teste** | A conta DocWallet que ele **já tem** (e-mail/senha dele, só no Netlify de staging) | Nada a criar. Serve para validar o fluxo de ponta a ponta. Não usar em produção: mistura os documentos dele com os do MyDataMed, consome a franquia do plano dele e quebra se ele trocar a senha. |
| **Produção (depois)** | Conta de serviço **dedicada** (usuário exclusivo MyDataMed) | Criar 1 usuário novo, confirmar plano/franquia, trocar só `DOCWALLET_SERVICE_EMAIL/PASSWORD` no Netlify de produção. Nenhuma mudança de código. |

As envs são as mesmas nas duas fases; só o e-mail/senha mudam. O
plano/franquia só vira problema em volume: Pro 10/mês e Equipe 40/mês
não cobrem um piloto de ~450 docs/mês — confirmar Business/parceiro ou
pacotes (+10 por R$ 9,90) antes de testar em volume, nunca no meio do
piloto. A conta dedicada de produção é item da lista mínima do Henrique
(ver `mydatamed-docwallet-lista-henrique.md`); nada disso bloqueia o
teste em staging.

## 5. Próximo passo recomendado: bridge MyDataMed no docwallet-backend

Hoje o servidor MyDataMed autentica com e-mail/senha de uma conta de
serviço. O padrão mais robusto já existe no backend DocWallet e deve ser
replicado para o MyDataMed:

- `dw_bridge.py` — `POST /api/bridge/nexa` recebe `{email, name}`, cria
  ou encontra o usuário e devolve `{success, user, token}`.
- `dw_nexoffice_signature_modes.py` — `GET /api/internal/nexoffice/...`
  com service key no header `X-NexOffice-Key` (ou `Authorization: Bearer`),
  comparada com `hmac.compare_digest` contra `NEXOFFICE_SERVICE_KEY`, e
  flag `NEXOFFICE_SIGNATURE_BRIDGE_ENABLED`.

Proposta (a implementar no repo `docwallet-backend`, não neste):

1. Novo `dw_mydatamed_bridge.py` espelhando `dw_bridge.py`:
   `POST /api/bridge/mydatamed` com header `X-MyDataMed-Key` (ou Bearer)
   + body `{email, name}` → `{success, user, token}`; usuário com
   `plan='mydatamed'`.
2. Env no Render do backend: `MYDATAMED_BRIDGE_ENABLED=true`,
   `MYDATAMED_SERVICE_KEY=<segredo forte>`.
3. No MyDataMed: `DOCWALLET_AUTH_MODE=bridge` +
   `DOCWALLET_BRIDGE_SECRET=<mesmo segredo>`. O cliente
   (`src/lib/docwallet.ts`, `loginViaBridge()`) já está escrito para
   esse contrato — hoje ele falha com erro explícito (404) até o endpoint
   existir.
4. Quando o bridge existir, a conta de serviço com senha pode ser
   desativada.

## Arquivos desta integração (neste repo)

- `src/lib/docwallet.ts` — cliente DocWallet (login/cache, requests, evidence).
- `src/app/api/prescriptions/[id]/send-docwallet/route.ts` — envio via DocWallet.
- `src/app/api/prescriptions/[id]/docwallet-status/route.ts` — sync + finalização.
- `SQL_DOCWALLET_ASSINATURA_V1.sql` — colunas + tabela de auditoria.
- `scripts/verify-docwallet.mjs` — verificação sem dependências.
- `src/lib/api.ts` / `src/app/prescriptions/[id]/page.tsx` — provider na UI (patch).
- `.env.example` — vars DocWallet.

## Verificação

```bash
node scripts/verify-docwallet.mjs                 # health + ICP config (sem credencial)
DOCWALLET_SERVICE_EMAIL=... DOCWALLET_SERVICE_PASSWORD=... \
  node scripts/verify-docwallet.mjs --login        # login + listagem (só leitura)
# ... --login --create-test                        # cria e cancela 1 request de teste
```

Teste ponta a ponta (depois do deploy em staging + SQL aplicado):
1. Criar receita rascunho (médico com CRM validado), 1 item sem tarja.
2. "Assinar com DocWallet" → volta `signUrl`; abrir e assinar no DocWallet.
3. Aguardar o polling → status `assinada`, PDF disponível, paciente
   notificado (received_documents + e-mail).
4. Repetir com item de tarja preta → 409 orientando ClickSign.
5. Conferir `docwallet_signature_events` no Supabase.
