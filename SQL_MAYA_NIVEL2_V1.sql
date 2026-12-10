-- MyDataMed — Maya Nível 2 (draft)
-- Rodar no Supabase SQL Editor. NÃO é aplicado por nenhum PR: o deploy do
-- portal não roda SQL.
--
-- O que cria (3 tabelas, escopo por profissional + produto):
--  1) professional_maya_delegation — delegação de Nível 2 (1 linha por
--     profissional + produto). Revogar = level volta a 1; a Maya volta ao
--     Nível 1 na hora. memory_opt_in vive aqui (1 linha de configurações).
--  2) professional_maya_actions — registro de TODAS as ações da Maya (até um
--     rascunho criado): o quê, quando, com qual delegação. Só leitura para o
--     profissional; escrita só via service role (rotas do portal).
--  3) professional_maya_memory — memória com opt-in (tom da clínica,
--     preferências do profissional). NUNCA conteúdo clínico nem dado de
--     paciente: só as chaves da allowlist que a rota /api/staff/memory aceita.
--
-- Regras duras (proposta §6 + §8.2, sempre):
-- - Uma Maya por produto: tudo com escopo (professional_user_id, product),
--   product = 'mydatamed' aqui. O que a Maya do MyDataMed sabe não vaza
--   para a do NexJud e vice-versa — sem memória compartilhada entre produtos.
-- - NADA externo sai sem aprovação (WhatsApp, e-mail, publicação,
--   agendamento, assinatura, cobrança). O Nível 2 só executa ações internas,
--   reversíveis e de baixo risco, dentro da delegação e do teto.
-- - RLS por profissional em todas as tabelas (auth.uid() = professional_user_id).

-- 1) Delegação de Nível 2 + opt-in de memória (1 linha por profissional + produto)
create table if not exists public.professional_maya_delegation (
  id uuid primary key default gen_random_uuid(),
  professional_user_id uuid references auth.users(id) on delete cascade not null,
  product text not null default 'mydatamed' check (product = 'mydatamed'),
  level integer not null default 1 check (level in (1, 2)),
  daily_followup_cap integer not null default 5 check (daily_followup_cap between 1 and 10),
  memory_opt_in boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (professional_user_id, product)
);

alter table public.professional_maya_delegation enable row level security;

drop policy if exists "maya_delegation_own_read" on public.professional_maya_delegation;
create policy "maya_delegation_own_read"
  on public.professional_maya_delegation for select
  using (auth.uid() = professional_user_id);

drop policy if exists "maya_delegation_own_write" on public.professional_maya_delegation;
create policy "maya_delegation_own_write"
  on public.professional_maya_delegation for all
  using (auth.uid() = professional_user_id)
  with check (auth.uid() = professional_user_id);

-- 2) Registro de ações da Maya (transparência + revogação num só lugar)
create table if not exists public.professional_maya_actions (
  id uuid primary key default gen_random_uuid(),
  professional_user_id uuid references auth.users(id) on delete cascade not null,
  product text not null default 'mydatamed' check (product = 'mydatamed'),
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  delegation_level integer not null default 1 check (delegation_level in (1, 2)),
  created_at timestamptz not null default now()
);

create index if not exists idx_maya_actions_professional_created
  on public.professional_maya_actions (professional_user_id, product, created_at desc);

alter table public.professional_maya_actions enable row level security;

drop policy if exists "maya_actions_own_read" on public.professional_maya_actions;
create policy "maya_actions_own_read"
  on public.professional_maya_actions for select
  using (auth.uid() = professional_user_id);
-- Sem policy de insert/update/delete para o usuário: só o service role
-- (rotas do portal) escreve aqui. O profissional lê e revoga a delegação.

-- 3) Memória com opt-in (tom da clínica, preferências do profissional)
create table if not exists public.professional_maya_memory (
  id uuid primary key default gen_random_uuid(),
  professional_user_id uuid references auth.users(id) on delete cascade not null,
  product text not null default 'mydatamed' check (product = 'mydatamed'),
  key text not null,
  value text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (professional_user_id, product, key)
);

alter table public.professional_maya_memory enable row level security;

drop policy if exists "maya_memory_own_read" on public.professional_maya_memory;
create policy "maya_memory_own_read"
  on public.professional_maya_memory for select
  using (auth.uid() = professional_user_id);

drop policy if exists "maya_memory_own_write" on public.professional_maya_memory;
create policy "maya_memory_own_write"
  on public.professional_maya_memory for all
  using (auth.uid() = professional_user_id)
  with check (auth.uid() = professional_user_id);

-- ---------------------------------------------------------------------------
-- Rotinas agendadas (estilo Dot) — como agendar a revisão semanal
-- A rota GET /api/staff/routines/weekly-review SÓ GERA a revisão (só-leitura
-- + rascunho): ela não agenda nada sozinha. Para rodar toda sexta às 18h:
--  Opção A (recomendada — mesmo deploy): Netlify Scheduled Function.
--  Criar netlify/functions/maya-weekly-review.mts chamando a rota com uma
--  service key interna, com `schedule = "0 18 * * 5"` no netlify.toml
--  (sexta 18h, America/Sao_Paulo — ver netlify.toml; o agendador do Netlify
--  usa UTC, ajustar para 21h UTC). A função só GRAVA o rascunho da revisão
--  numa tabela/ação visível no portal; nada é enviado para fora.
--  Opção B: cron externo (ex.: GitHub Actions schedule) fazendo GET na rota
--  com o Bearer de um usuário de serviço. Não inventar um agendador dentro
--  do Next.js — não existe um rodando no deploy atual.
-- O lembrete mensal de créditos/peças segue o mesmo desenho (1x/mês, mesma
-- rota com ?period=monthly, ou uma segunda scheduled function).
-- ---------------------------------------------------------------------------
