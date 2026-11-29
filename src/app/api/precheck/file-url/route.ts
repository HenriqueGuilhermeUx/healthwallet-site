import { NextRequest, NextResponse } from 'next/server'
import { loadOwnedSubmission, PRECHECK_EXAMS_BUCKET } from '@/lib/server/precheck'

// Link temporário (5 minutos) para o profissional abrir o exame original.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const owned = await loadOwnedSubmission(req, String(body.submissionId || ''))
  if ('error' in owned) return NextResponse.json({ error: owned.error }, { status: owned.status })

  const files = Array.isArray(owned.submission.exam_files) ? owned.submission.exam_files : []
  const file = files[Number(body.index)]
  if (!file?.path) return NextResponse.json({ error: 'Arquivo não encontrado.' }, { status: 404 })

  const { data, error } = await owned.supabase.storage
    .from(PRECHECK_EXAMS_BUCKET)
    .createSignedUrl(file.path, 300)
  if (error || !data) return NextResponse.json({ error: 'Não foi possível abrir o arquivo.' }, { status: 500 })

  await owned.supabase.from('patient_precheck_events').insert({
    link_id: owned.submission.link_id,
    submission_id: owned.submission.id,
    professional_user_id: owned.userId,
    actor_user_id: owned.userId,
    event_type: 'exam_file_viewed',
    description: 'Profissional abriu um exame enviado na pré-consulta.',
    metadata: { index: Number(body.index) },
  }).then(() => undefined, () => undefined)

  return NextResponse.json({ url: data.signedUrl })
}
