-- MyDataMed — pré-consulta com exames e resumo por IA (29/11/2026)
-- Rodar ANTES do deploy deste PR.

-- 1) Bucket privado para os exames enviados pelo paciente.
--    Sem policies: só a service role (rotas do servidor) lê e grava.
--    O paciente sobe por URL assinada de uso único.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('precheck-exams', 'precheck-exams', false, 15728640,
        ARRAY['application/pdf','image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2) Colunas novas na submissão.
ALTER TABLE public.patient_precheck_submissions
  ADD COLUMN IF NOT EXISTS exam_files JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS consent_exam_ai BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ai_summary JSONB,
  ADD COLUMN IF NOT EXISTS ai_summary_status TEXT,
  ADD COLUMN IF NOT EXISTS ai_summary_at TIMESTAMPTZ;

COMMENT ON COLUMN public.patient_precheck_submissions.exam_files IS
  'Exames enviados na pré-consulta: [{path,name,type,size,extraction,extracted_at,extraction_error}] no bucket privado precheck-exams.';
COMMENT ON COLUMN public.patient_precheck_submissions.ai_summary IS
  'Resumo de 1 página gerado por IA para revisão do profissional. Não é diagnóstico.';
