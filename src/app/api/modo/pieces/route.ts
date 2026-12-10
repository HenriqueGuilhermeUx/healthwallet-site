// POST /api/modo/pieces — criar rascunho de peça no bridge da Modo.
// Fase 1 — Maya Nível 2: o brief da Modo do Nível 1 passa a poder virar
// rascunho de fato no bridge (PR #204, só-proposta) — sempre com a aprovação
// do profissional antes de criar (o POST em si é o toque de aprovação na UI).
// Sem MODO_INTERNAL_API_URL + MYDATAMED_SERVICE_KEY, responde 503
// bridge_not_configured e a UI volta a copiar o brief (Nível 1).
// Contrato real do bridge (repo modo @ 282dafc, corrigido 10/12 — antes o
// portal chamava POST .../pieces com Authorization: Bearer, que não existe):
//   POST {base}/api/v1/internal/mydatamed/marketing/v1/content/drafts
//   headers x-mydatamed-key + x-mydatamed-workspace-id (id do profissional)
//   body ContentDraftInput { brandName, niche, contentType, objective,
//   brief (10–2000), channel } → 201 { request: { id }, governance }.
// O bridge só cria rascunho — nada publica sem aprovação, e a publicação
// direta no Instagram segue travada até o Meta App Review. Sem token → 401.

import { NextRequest } from 'next/server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { createModoPieceDraft, getModoBridgeConfig, resolveModoBrandName } from '@/lib/modo'
import { logMayaAction } from '@/lib/maya-actions'
import { getSupabaseAdmin } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    if (!getModoBridgeConfig()) {
      return staffJson({ success: false, error: 'bridge_not_configured' }, 503)
    }

    const body = await req.json().catch(() => ({}))
    const topic = String(body?.topic || '').trim().slice(0, 200)
    // O bridge valida brief com min 10 e max 2000 (ContentDraftInput, zod).
    const brief = String(body?.brief || '').trim().slice(0, 2000)
    if (!topic || brief.length < 10) return staffJson({ success: false, error: 'brief_required' }, 400)

    // Nome da marca: nome do profissional (tabela professionals); sem ele,
    // fallback documentado em resolveModoBrandName. A busca é best-effort —
    // sem service key ou sem registro, segue com o fallback.
    let brandName = resolveModoBrandName(null, null)
    try {
      const admin = getSupabaseAdmin()
      const { data } = await admin
        .from('professionals')
        .select('full_name, specialty')
        .eq('user_id', user.id)
        .maybeSingle()
      brandName = resolveModoBrandName(
        (data?.full_name as string | null) ?? null,
        (data?.specialty as string | null) ?? null,
      )
    } catch {
      // Segue com o fallback — a criação do rascunho não depende do nome.
    }

    const result = await createModoPieceDraft({
      professionalUserId: user.id,
      workspaceId: user.id,
      brandName,
      topic,
      brief,
    })
    if (!result.ok) {
      return staffJson({ success: false, error: result.error }, result.status === 503 ? 503 : 502)
    }

    await logMayaAction(user.id, 'modo_piece_draft_created', { topic, piece_id: result.pieceId }, 1)

    return staffJson({ success: true, pieceId: result.pieceId, status: 'draft' })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'bridge_unavailable'
    console.error('[Modo pieces]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
