// GET /api/staff/context — contexto só-leitura do profissional logado.
// Fase 1 — expansão da Maya (Nível 1). Monta o contexto operacional a partir
// de dados que já existem no portal (ver src/lib/staff-context.ts):
// agenda do dia, tarefas CRM pendentes, handoffs SmartBots pendentes,
// créditos Modo, status do SmartBots e assinaturas pendentes (só status).
// NUNCA conteúdo clínico. Sem token → 401. Também devolve o briefing do
// dia (padrão getAttentionFeed da Nexa): itens só-leitura, máx. 12.

import { NextRequest } from 'next/server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { buildBriefing, buildStaffContext } from '@/lib/staff-context'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const context = await buildStaffContext(user.id)
    return staffJson({
      success: true,
      context,
      briefing: buildBriefing(context),
    })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'context_unavailable'
    console.error('[Staff context]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
