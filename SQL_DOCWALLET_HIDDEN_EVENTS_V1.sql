-- DocWallet escondido (frente D): eventos de webhook p/ idempotencia.
-- NAO APLICADO por esta PR. Rodar manualmente no SQL Editor apos review.
create table if not exists public.docwallet_hidden_events (
  id bigint generated always as identity primary key,
  external_ref text not null,
  event text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  unique (external_ref, event)
);
alter table public.docwallet_hidden_events enable row level security;
-- Sem policies: acesso so via service role (webhook server-side).
