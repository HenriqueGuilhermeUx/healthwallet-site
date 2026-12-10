-- =====================================================
-- MYDATAMED - INTEGRAÇÃO DOCWALLET (ASSINATURA) V1
-- Execute no Supabase do healthwallet-site (SQL Editor).
-- Complementa SQL_PRESCRIPTION_MODULE.sql (tabela `receitas`).
--
-- 1) Colunas DocWallet em `receitas` (o fluxo ClickSign continua
--    intacto; as colunas clicksign_* NÃO são removidas).
-- 2) Tabela de auditoria `docwallet_signature_events`: cada chamada
--    relevante ao DocWallet (criação, checagem de status, conclusão,
--    cancelamento) gera uma linha. NÃO guarda CPF/IP/geolocalização —
--    a evidência completa vive no backend DocWallet e é reconsultável
--    pelo request_id.
-- =====================================================

ALTER TABLE public.receitas
  ADD COLUMN IF NOT EXISTS signature_provider TEXT,
  ADD COLUMN IF NOT EXISTS docwallet_request_id TEXT,
  ADD COLUMN IF NOT EXISTS docwallet_party_id TEXT,
  ADD COLUMN IF NOT EXISTS docwallet_party_code TEXT,
  ADD COLUMN IF NOT EXISTS docwallet_sign_url TEXT,
  ADD COLUMN IF NOT EXISTS docwallet_content_hash TEXT,
  ADD COLUMN IF NOT EXISTS docwallet_final_hash TEXT,
  ADD COLUMN IF NOT EXISTS docwallet_pdf_path TEXT;

-- constraint: provider só aceita os valores conhecidos (ou NULL = fluxo antigo)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'receitas_signature_provider_check'
  ) THEN
    ALTER TABLE public.receitas
      ADD CONSTRAINT receitas_signature_provider_check
      CHECK (signature_provider IS NULL OR signature_provider IN ('clicksign', 'docwallet', 'assinatura_propria'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_receitas_docwallet_request_id
  ON public.receitas(docwallet_request_id);

CREATE INDEX IF NOT EXISTS idx_receitas_signature_provider
  ON public.receitas(signature_provider);

-- -----------------------------------------------------
-- Auditoria das assinaturas DocWallet
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.docwallet_signature_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receita_id BIGINT REFERENCES public.receitas(id) ON DELETE SET NULL,
  request_id TEXT,
  event_type TEXT NOT NULL, -- request_created | status_check | completed | canceled | error
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_docwallet_events_receita
  ON public.docwallet_signature_events(receita_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_docwallet_events_request
  ON public.docwallet_signature_events(request_id, created_at DESC);

-- RLS: só service_role (o backend Next.js usa getSupabaseAdmin).
-- Não há leitura pelo app do paciente; a prova para o paciente vai em
-- `received_documents.digital_signature` (resumo, sem dado sensível).
ALTER TABLE public.docwallet_signature_events ENABLE ROW LEVEL SECURITY;
