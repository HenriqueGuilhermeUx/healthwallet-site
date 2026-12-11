-- DocWallet escondido (frente D + rodada 3): dedupe idempotente de webhook.
-- NAO APLICADO por esta PR. Rodar manualmente no SQL Editor apos review,
-- antes de ligar DOCWALLET_HIDDEN_ENABLED / cadastrar o webhook.
create table if not exists public.docwallet_hidden_events (
  event_id text primary key,
  event_type text not null,
  signature_id text,
  received_at timestamptz not null default now()
);
alter table public.docwallet_hidden_events enable row level security;
-- Sem policies: acesso so via service role (webhook server-side).
