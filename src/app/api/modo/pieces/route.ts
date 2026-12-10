// POST /api/modo/pieces — criar rascunho de peça no bridge da Modo.
// Fase 1 — Maya Nível 2: o brief da Modo do Nível 1 passa a poder virar
// rascunho de fato no bridge (PR #204, só-proposta) — sempre com a aprovação
// do profissional antes de criar (o POST em si é o toque de aprovação na UI).
// Sem MODO_INTERNAL_API_URL + MYDATAMED_SERVICE_KEY, responde 503
// bridge_not_configured e a UI volta a copiar o brief (Nível 1).
// O bridge só recebe rascunho (status 'draft', publishing: false) — nada
// publica sem aprovação, e a publicação direta no Instagram segue travada
// até o Meta App Review. Sem token → 401.

import { NextRequest } from 'next/server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { createModoPieceDraft, getModoBridgeConfig } from '@/lib/modo'
import { logMayaAction } from '@/lib/maya-actions'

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
    const brief = String(body?.brief || '').trim().slice(0, 5000)
    if (!topic || !brief) return staffJson({ success: false, error: 'brief_required' }, 400)

    const result = await createModoPieceDraft({ professionalUserId: user.id, topic, brief })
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
