import { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin'

// Exames enviados pelo paciente na pré-consulta. O bucket é privado e só a
// service role lê ou grava; o paciente sobe por URL assinada de uso único.
export const PRECHECK_EXAMS_BUCKET = 'precheck-exams'
export const PRECHECK_MAX_FILES = 5
export const PRECHECK_MAX_FILE_BYTES = 15 * 1024 * 1024
export const PRECHECK_ALLOWED_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export type PrecheckExamFile = {
  path: string
  name: string
  type: string
  size: number
  extraction?: any
  extracted_at?: string
  extraction_error?: string | null
}

export function isValidPrecheckToken(token: string) {
  return /^[a-f0-9]{16,128}$/i.test(token)
}

/** Link público aberto, ainda dentro da validade e do limite de envios. */
export async function loadOpenPrecheckLink(token: string) {
  if (!isValidPrecheckToken(token)) return null
  const supabase = getSupabaseAdmin()
  const { data: link } = await supabase
    .from('patient_precheck_links')
    .select('*')
    .eq('public_token', token)
    .maybeSingle()
  if (!link || link.status !== 'open') return null
  if (link.expires_at && new Date(link.expires_at).getTime() <= Date.now()) return null
  if (link.max_submissions && Number(link.submission_count || 0) >= Number(link.max_submissions)) return null
  return link
}

/** Só aceita arquivos que pertencem à pasta do próprio link. */
export function sanitizeExamFiles(input: any, linkId: string): PrecheckExamFile[] {
  if (!Array.isArray(input)) return []
  return input
    .slice(0, PRECHECK_MAX_FILES)
    .map((file: any) => ({
      path: String(file?.path || ''),
      name: String(file?.name || 'exame').slice(0, 160),
      type: String(file?.type || ''),
      size: Number(file?.size || 0),
    }))
    .filter(
      (file) =>
        file.path.startsWith(`${linkId}/`) &&
        !file.path.includes('..') &&
        Boolean(PRECHECK_ALLOWED_TYPES[file.type]) &&
        file.size > 0 &&
        file.size <= PRECHECK_MAX_FILE_BYTES,
    )
}

/** Profissional autenticado e dono da submissão. */
export async function loadOwnedSubmission(req: NextRequest, submissionId: string) {
  const auth = req.headers.get('authorization') || ''
  const accessToken = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : ''
  if (!accessToken) return { error: 'Sessão ausente.', status: 401 as const }
  if (!/^[0-9a-f-]{36}$/i.test(submissionId)) return { error: 'Pré-consulta inválida.', status: 400 as const }

  const supabase = getSupabaseAdmin()
  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken)
  if (authError || !authData?.user) return { error: 'Sessão inválida.', status: 401 as const }

  const { data: submission } = await supabase
    .from('patient_precheck_submissions')
    .select('*')
    .eq('id', submissionId)
    .maybeSingle()
  if (!submission || submission.professional_user_id !== authData.user.id) {
    return { error: 'Pré-consulta não encontrada.', status: 404 as const }
  }
  return { supabase, submission, userId: authData.user.id }
}
