# Maya Nível 2 no portal MyDataMed (draft)

Data: 10/12/2026. Autorização do Henrique (~08:59 -03): "Manda bala em tudo,
quero ela no nivel 5" — nível máximo da escada (§8.2 da proposta
`workspace/proactivity/ecossistema/fase-1/maya-o-que-mais-pode-fazer.md`).
PR em draft, sem mergear. Base: PR #30 (branch
`draft/ecossistema-fase1-maya-expansao`).

## O que é o Nível 2

A Maya executa sozinha SÓ ações internas, reversíveis e de baixo risco,
dentro de uma delegação explícita com teto — e tudo fica registrado:

| Ação delegada | O que faz |
|---|---|
| Organizar fila de tarefas | Ordena as tarefas do CRM por prazo (vencidas primeiro). Só ordena, não muda nada no banco. |
| Criar follow-ups pós-consulta | Cria rascunhos visíveis (metadata `is_draft: true`) a partir das consultas realizadas nos últimos 7 dias — só id + data, sem nome de paciente e sem conteúdo clínico. Teto padrão 5/dia. |
| Lista de encaixes da semana | Dias seg–sáb sem consultas nesta semana. |
| Rascunho de mensagem de retorno | Preenche o texto (usa o tom da clínica quando a memória está com opt-in). |

**Regra permanente:** nada externo sai sem aprovação — WhatsApp, e-mail,
publicação, agendamento, assinatura, cobrança. Isso não é fase, é regra.

## Pré-requisito: rodar o SQL

Rodar `SQL_MAYA_NIVEL2_V1.sql` no Supabase SQL Editor (o deploy não roda
SQL). Cria 3 tabelas com RLS por profissional, escopo produto `mydatamed`:

- `professional_maya_delegation` — delegação (1 linha por profissional +
  produto): level 1/2, teto diário (1–10, padrão 5), `memory_opt_in`.
- `professional_maya_actions` — registro de todas as ações (o quê, quando,
  com qual delegação). Só leitura para o profissional; escrita via service
  role (rotas do portal).
- `professional_maya_memory` — memória com opt-in (allowlist: `clinic_tone`,
  `preferences`). Nunca conteúdo clínico nem dado de paciente.

Sem as tabelas, as rotas respondem 503 `*_unavailable` e a Maya continua
no Nível 1.

## Rotas novas

| Rota | Método | O que faz |
|---|---|---|
| `/api/staff/delegation` | GET / POST | Lê / concede (level 2) ou revoga (level 1) a delegação. Revogada, volta ao Nível 1 na hora. |
| `/api/staff/actions` | GET | Registro de ações (últimas 50). |
| `/api/staff/memory` | GET / POST / DELETE | Memória com opt-in; POST exige opt-in (403 `memory_opt_in_required`); DELETE apaga tudo. |
| `/api/staff/delegate` | POST `{ task }` | Executa a ação delegada. Sem Nível 2: 403 `delegation_required`. Acima do teto: 409 `daily_cap_reached`. |
| `/api/staff/routines/weekly-review` | GET | Gera a revisão da semana (só-leitura + rascunho, dentro do portal). |
| `/api/modo/pieces` | POST `{ topic, brief }` | Cria o rascunho da peça no bridge da Modo (só-proposta). Sem chave: 503 `bridge_not_configured`. |

## Cliente Modo (`src/lib/modo.ts`)

`createModoPieceDraft()` fala com o bridge da Modo (PR #204, mergeado no
repo modo em `282dafc`) em
`{MODO_INTERNAL_API_URL}{MODO_INTERNAL_API_PREFIX}/content/drafts`, com
headers `x-mydatamed-key` + `x-mydatamed-workspace-id` (id do profissional),
body ContentDraftInput
`{ brandName, niche: 'saude_estetica', contentType, objective, brief, channel: 'Instagram' }`
e resposta `201 { request: { id }, governance }` — o ID do rascunho está em
`request.id`. O contrato espelha o `nexoffice-marketing-routes`
(só-proposta). Corrigido 10/12: a versão anterior chamava
`POST .../pieces` com `Authorization: Bearer` e body
`{ professional_user_id, topic, brief, status, publishing }` — rota, auth,
body e id que não existem no bridge. O brief da Modo no chat agora vira
rascunho de fato com o toque "Criar rascunho na Modo"; sem bridge, volta a
copiar o texto (Nível 1).

## Rotinas agendadas (estilo Dot)

A rota de revisão semanal SÓ GERA a revisão — ela não agenda nada sozinha.
Para rodar toda sexta às 18h ("sua semana: X consultas, Y follow-ups
pendentes, Z créditos da Modo"):

- **Opção A (recomendada):** Netlify Scheduled Function chamando a rota com
  uma service key interna, `schedule = "0 18 * * 5"` no `netlify.toml`
  (o agendador usa UTC — ajustar para 21h UTC). A função só grava o rascunho
  no portal; nada é enviado para fora.
- **Opção B:** cron externo (ex.: GitHub Actions `schedule`) fazendo GET na
  rota com Bearer de um usuário de serviço.

O lembrete mensal de créditos/peças segue o mesmo desenho (1x/mês).
Não inventar um agendador dentro do Next.js — não existe um rodando.

## UI

No `MayaCard` (não no compacto da `/agenda`), seção "Configurações da
Maya": ativar/revogar o Nível 2, botões das ações delegadas, revisão da
semana, toggle de memória + campos (tom da clínica, preferências) +
"Apagar toda a memória", e o registro de ações.

## Uma Maya por produto

Contexto, memória e delegação com escopo (profissional + produto
`mydatamed`) — ver `MAYA_PRODUCT` em `src/lib/maya-level2.ts` e o comentário
na rota `/api/staff/context`. O que a Maya do MyDataMed sabe não vaza para
a do NexJud e vice-versa.

## Envs novas (`.env.example`)

- `MODO_INTERNAL_API_URL` — base da API da Modo (bridge).
- `MYDATAMED_SERVICE_KEY` — chave do bridge MyDataMed (nunca commitar o valor).
