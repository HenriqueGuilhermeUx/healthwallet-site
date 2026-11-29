import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin'
import {
  loadOpenPrecheckLink,
  PRECHECK_ALLOWED_TYPES,
  PRECHECK_EXAMS_BUCKET,
  PRECHECK_MAX_FILE_BYTES,
} from '@/lib/server/precheck'

// Devolve uma URL assinada de uso único para o paciente subir um exame direto
// no bucket privado, sem passar o arquivo pela função (limite de tamanho).
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const token = String(body.token || '').trim()
    const contentType = String(body.contentType || '')
    const size = Number(body.size || 0)

    const link = await loadOpenPrecheckLink(token)
    if (!link) return NextResponse.json({ error: 'Link indisponível.' }, { status: 404 })

    const ext = PRECHECK_ALLOWED_TYPES[contentType]
    if (!ext) return NextResponse.json({ error: 'Envie PDF, JPG, PNG ou WEBP.' }, { status: 400 })
    if (!size || size > PRECHECK_MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Cada arquivo pode ter até 15 MB.' }, { status: 400 })
    }

    const path = `${link.id}/${randomUUID()}.${ext}`
    const supabase = getSupabaseAdmin()
    const { data, error } = await supabase.storage.from(PRECHECK_EXAMS_BUCKET).createSignedUploadUrl(path)
    if (error || !data) throw error || new Error('Falha ao preparar o envio')

    return NextResponse.json({ path, uploadToken: data.token })
  } catch {
    return NextResponse.json({ error: 'Não foi possível preparar o envio do exame.' }, { status: 500 })
  }
}
