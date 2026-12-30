// POST /api/staff/assistant — chat da Maya.
// Fase 1 — expansão (Nível 1). Recebe a mensagem do profissional + o
// contexto operacional da /api/staff/context e chama a função
// `mydatamed-assistant` do smart-bot-staff (molde: nexoffice-assistant.mts —
// auth por service key, só contexto operacional, zero ação externa).
//
// A função existe no smart-bot-staff (mydatamed-assistant): sem
// STAFF_ASSISTANT_URL + MYDATAMED_ASSISTANT_SERVICE_KEY configuradas, a
// rota responde 503 `assistant_not_configured` (claro, sem vazar detalhe
// interno) e o MayaCard cai para o modo local (contexto + base de
// conhecimento curada).
// Guardrails: a assistente nunca diagnostica/receita; o aviso vai na UI.
// Contrato com a função (auditoria 10/12, Q1): a função exige o header
// `x-mydatamed-professional-id` (400 `mydatamed_professional_required`
// sem ele) e confere `context.professional.id` contra ele (403 em
// mismatch) — o header e o id no contexto são enviados aqui.

import { NextRequest } from 'next/server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { MYDATAMED_KNOWLEDGE } from '@/lib/staff-context'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const body = await req.json().catch(() => ({}))
    const message = String(body?.message || '').trim().slice(0, 12000)
    if (!message) {
      return staffJson({ success: false, error: 'message_required' }, 400)
    }

    const assistantUrl = String(process.env.STAFF_ASSISTANT_URL || '').trim()
    const serviceKey = String(process.env.MYDATAMED_ASSISTANT_SERVICE_KEY || '').trim()
    if (!assistantUrl || !serviceKey) {
      return staffJson(
        {
          success: false,
          error: 'assistant_not_configured',
          message:
            'A assistente conversacional ainda não está ligada — a Maya responde com a agenda, o CRM e a base de conhecimento do portal.',
        },
        503,
      )
    }

    const response = await fetch(assistantUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${serviceKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
        'x-staff-source': 'mydatamed',
        'x-staff-subject': String(user.id).slice(0, 200),
        // Header obrigatório da função mydatamed-assistant (auditoria
        // 10/12, Q1): sem ele a função devolve 400
        // `mydatamed_professional_required` e todo chat falha.
        'x-mydatamed-professional-id': String(user.id).slice(0, 200),
      },
      // Só contexto operacional (montado pela /api/staff/context) + a base
      // de conhecimento curada. Nenhum dado clínico.
      body: JSON.stringify({
        message,
        context: body?.context ?? null,
        knowledge: MYDATAMED_KNOWLEDGE,
        professionalId: user.id,
      }),
      signal: AbortSignal.timeout(55_000),
    })

    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) {
      // Teto diário da Maya (Staff): repassa o 429 com a mensagem clara —
      // sem isso o card caía para o modo local em silêncio e o profissional
      // não sabia que bateu no limite.
      if (response.status === 429 && payload?.error === 'assistant_daily_limit_reached') {
        return staffJson(
          {
            success: false,
            error: 'assistant_daily_limit_reached',
            message:
              typeof payload?.message === 'string' && payload.message
                ? payload.message
                : 'Você atingiu o limite diário de mensagens da Maya. Tente novamente amanhã.',
            retryAfterSeconds:
              typeof payload?.retryAfterSeconds === 'number' ? payload.retryAfterSeconds : null,
          },
          429,
        )
      }
      if (payload?.error === 'assistant_usage_store_unavailable') {
        return staffJson(
          { success: false, error: 'assistant_usage_store_unavailable' },
          503,
        )
      }
      return staffJson({ success: false, error: 'assistant_unavailable' }, 502)
    }

    return staffJson({
      success: true,
      source: 'assistant',
      response: String(payload?.response || ''),
    })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'assistant_unavailable'
    console.error('[Staff assistant]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
