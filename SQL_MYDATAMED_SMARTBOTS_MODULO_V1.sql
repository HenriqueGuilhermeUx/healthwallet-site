-- MyDataMed — ponte mínima SmartBots + Modo (draft)
-- Rodar no Supabase SQL Editor. NÃO é aplicado por nenhum PR: o deploy do
-- portal não roda SQL. Depois de rodar, a ativação do /whatsapp passa a
-- gravar o módulo e a flag crm_smartbots passa a valer por plano.
--
-- Regras duras:
-- - Nada aqui toca o Kapso, nada contrata número, nada cobra ninguém.
-- - O bot nunca acessa prontuário, exames, medicamentos ou receitas:
--   a ponte só carrega dados do perfil público + agenda + pré-atendimento.

-- 1) Estado do módulo SmartBots por profissional (1 linha por profissional)
create table if not exists public.professional_smartbots_modules (
  id uuid primary key default gen_random_uuid(),
  professional_user_id uuid references auth.users(id) on delete cascade not null,
  professional_id uuid,
  status text not null default 'draft'
    check (status in ('draft', 'waitlist', 'connect_requested', 'active_pending_provisioning', 'active', 'paused')),
  whatsapp_status text not null default 'later'
    check (whatsapp_status in ('later', 'waitlist', 'connect_requested', 'connected')),
  agenda_source text not null default 'calcom',
  agenda_status text not null default 'pending'
    check (agenda_status in ('pending', 'connected')),
  smartbots_bot_id text,
  activation_token_hash text,
  clinic_snapshot jsonb not null default '{}'::jsonb,
  standard_answers jsonb not null default '{}'::jsonb,
  handoff jsonb not null default '{}'::jsonb,
  flag_enabled boolean not null default false,
  responses_used_month integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (professional_user_id)
);

create index if not exists idx_smartbots_modules_status
  on public.professional_smartbots_modules (status);

alter table public.professional_smartbots_modules enable row level security;

drop policy if exists "smartbots_modules_own_read" on public.professional_smartbots_modules;
create policy "smartbots_modules_own_read"
  on public.professional_smartbots_modules for select
  using (auth.uid() = professional_user_id);

drop policy if exists "smartbots_modules_own_write" on public.professional_smartbots_modules;
create policy "smartbots_modules_own_write"
  on public.professional_smartbots_modules for all
  using (auth.uid() = professional_user_id)
  with check (auth.uid() = professional_user_id);

-- 2) Vínculo MyDataMed ↔ Modo (1 organização Modo por profissional/clínica)
create table if not exists public.professional_modo_links (
  id uuid primary key default gen_random_uuid(),
  professional_user_id uuid references auth.users(id) on delete cascade not null,
  modo_organization_id text,
  modo_brand_id text,
  plan_pieces integer not null default 0,
  pieces_used_month integer not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (professional_user_id)
);

alter table public.professional_modo_links enable row level security;

drop policy if exists "modo_links_own_read" on public.professional_modo_links;
create policy "modo_links_own_read"
  on public.professional_modo_links for select
  using (auth.uid() = professional_user_id);

drop policy if exists "modo_links_own_write" on public.professional_modo_links;
create policy "modo_links_own_write"
  on public.professional_modo_links for all
  using (auth.uid() = professional_user_id)
  with check (auth.uid() = professional_user_id);

-- 3) Ligar a flag crm_smartbots para quem já tem plano Pro ou Clinic.
-- A flag já estava prevista no SQL comercial (feature_key 'crm_smartbots').
-- Planos Start continuam sem a flag: o bot entra como add-on, com liberação
-- manual depois da contratação. Nada é cobrado por este SQL.
insert into public.professional_feature_access
  (professional_user_id, feature_key, access_level, enabled, source)
select professional_user_id, 'crm_smartbots', 'pro', true, 'smartbots_module_v1'
from public.professional_commercial_subscriptions
where plan_code in ('pro', 'clinic')
on conflict (professional_user_id, feature_key)
do update set enabled = true, access_level = 'pro', updated_at = now();
