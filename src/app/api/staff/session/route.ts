// GET /api/staff/session — valida a sessão do profissional para o Staff/Maya.
// Fase 1 do ecossistema. Espelha netlify/functions/staff-session.mjs do app
// do paciente (repo healthwallet, commit b9ab13b9).
// OBRIGATÓRIA: o gateway staff-capabilities valida a sessão do portal
// chamando GET <STAFF_HEALTHWALLET_SESSION_URL> (default
// https://mydatamed.com/api/staff/session) com o Bearer, esperando
// { valid: true, userId === subjectId }. Não expõe dados clínicos nem de
// perfil: devolve só { valid, userId, source }.

import { NextRequest } from 'next/server'
import { STAFF_SOURCE, staffJson, validateStaffSession } from '@/lib/staff'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ valid: false, error: 'unauthorized' }, 401)

    return staffJson({
      valid: true,
      userId: user.id,
      source: STAFF_SOURCE,
    })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const status = Number(err?.status || 502)
    const code =
      typeof err?.code === 'string' && err.code ? err.code : 'session_unavailable'
    console.error('[Staff session]', code)
    return staffJson(
      { valid: false, error: code },
      status >= 400 && status < 600 ? status : 502,
    )
  }
}
