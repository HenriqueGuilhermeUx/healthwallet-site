// POST /api/staff/capabilities — proxy do portal MyDataMed para o Staff/Maya.
// Fase 1 do ecossistema. Espelha netlify/functions/staff-capabilities.mjs do
// app do paciente (repo healthwallet, commit b9ab13b9) e o contrato REAL do
// gateway (repo smart-bot-staff v2.4.0, staff-capabilities.mts):
// - Fala DIRETO com o gateway (default
//   https://app.smartbots.club/.netlify/functions/staff-capabilities), com
//   headers X-Staff-Source: mydatamed e X-Staff-Subject: <user id, máx 200>.
// - Só aceita capability 'web.appointment.search' (outra → 403 unsupported_scope).
// - message é obrigatória, até 12000 chars (limite do gateway).
// - consent é repassado: sem consent o gateway responde handled: true,
//   status: 'needs_confirmation', confirmationKind:
//   'external_web_search_consent' — a UI pede o consentimento e rechama com
//   consent: true. O proxy NÃO bloqueia sem consentimento.
// - NUNCA envia dados clínicos ao Staff: o payload leva só capability,
//   message e consent (sem profile).
// - Upstream com timeout 55s, repassando handled/status/confirmationKind/
//   response/options (máx 5) + privacy { persistedInStaff: false,
//   clinicalContextIncluded: false }.

import { NextRequest } from 'next/server'
import {
  STAFF_CAPABILITIES_DEFAULT_URL,
  STAFF_CAPABILITY_APPOINTMENT_SEARCH,
  STAFF_SOURCE,
  bearerToken,
  staffJson,
  validateStaffSession,
} from '@/lib/staff'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const body = await req.json().catch(() => ({}))
    const capability = String(body?.capability || '').trim()
    const message = String(body?.message || '').trim().slice(0, 12000)
    const consent = body?.consent === true

    if (capability !== STAFF_CAPABILITY_APPOINTMENT_SEARCH) {
      return staffJson({ success: false, error: 'unsupported_scope' }, 403)
    }
    if (!message) {
      return staffJson({ success: false, error: 'message_required' }, 400)
    }

    const staffUrl = process.env.STAFF_CAPABILITIES_URL || STAFF_CAPABILITIES_DEFAULT_URL

    const response = await fetch(staffUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${bearerToken(req)}`,
        'content-type': 'application/json',
        accept: 'application/json',
        'x-staff-source': STAFF_SOURCE,
        'x-staff-subject': String(user.id).slice(0, 200),
      },
      // Sem dados clínicos no payload: só capability, message e consent.
      body: JSON.stringify({
        capability: STAFF_CAPABILITY_APPOINTMENT_SEARCH,
        message,
        consent,
      }),
      signal: AbortSignal.timeout(55_000),
    })

    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) {
      return staffJson(
        {
          success: false,
          error: String(payload?.error || 'staff_capability_unavailable'),
        },
        response.status,
      )
    }

    return staffJson({
      success: true,
      handled: payload?.handled === true,
      status: payload?.status || null,
      confirmationKind: payload?.confirmationKind || null,
      response: String(payload?.response || ''),
      options: Array.isArray(payload?.options) ? payload.options.slice(0, 5) : [],
      privacy: {
        persistedInStaff: false,
        clinicalContextIncluded: false,
      },
    })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    // Só repassa códigos de erro em string; códigos numéricos de rede
    // (ex.: undici) viram o erro genérico para não vazar detalhe interno.
    const code =
      typeof err?.code === 'string' && err.code ? err.code : 'staff_capability_unavailable'
    console.error('[Staff capability]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
