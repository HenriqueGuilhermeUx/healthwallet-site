// GET /api/staff/routines/weekly-review — revisão da semana (rotina estilo Dot).
// Fase 1 — Maya Nível 2 (§8.4: "revisão da semana toda sexta às 18h").
//
// A rota SÓ GERA a revisão (só-leitura + rascunho): "sua semana: X consultas,
// Y follow-ups pendentes, Z créditos da Modo". Ela NÃO agenda nada sozinha
// e NÃO envia nada para fora — a revisão aparece dentro do portal.
// Como agendar (ver SQL_MAYA_NIVEL2_V1.sql): Netlify Scheduled Function
// (sexta 18h, schedule "0 18 * * 5" — ajustar para UTC no netlify.toml) ou
// cron externo chamando esta rota; não existe agendador dentro do Next.js.
// O lembrete mensal de créditos/peças segue o mesmo desenho (1x/mês).
// A geração fica registrada como weekly_review_generated.
// Sem token → 401.

import { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { buildStaffContext } from '@/lib/staff-context'
import { logMayaAction } from '@/lib/maya-actions'
import { currentWeekBounds, formatWeeklyReview } from '@/lib/maya-level2'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const week = currentWeekBounds()
    const admin = getSupabaseAdmin()

    const [context, scheduled] = await Promise.all([
      buildStaffContext(user.id),
      admin
        .from('professional_appointments')
        .select('id', { count: 'exact', head: true })
        .eq('professional_user_id', user.id)
        .gte('starts_at', week.start)
        .lte('starts_at', week.end),
    ])

    // Consultas realizadas: a tabela consultations usa medico_id (id do
    // profissional), não user_id — contar só quando der para mapear.
    const { data: professional } = await admin
      .from('professionals')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle()
    const professionalId = (professional as Record<string, unknown> | null)?.id as string | null
    let consultationsDone = 0
    if (professionalId) {
      const { count } = await admin
        .from('consultations')
        .select('id', { count: 'exact', head: true })
        .eq('medico_id', professionalId)
        .eq('status', 'realizada')
        .gte('data_consulta', week.start.slice(0, 10))
        .lte('data_consulta', week.end.slice(0, 10))
      consultationsDone = count || 0
    }

    const review = formatWeeklyReview({
      weekLabel: week.label,
      consultationsDone,
      consultationsScheduled: scheduled.count || 0,
      followupsPending: context.crmTasks.available ? context.crmTasks.pending : 0,
      followupsOverdue: context.crmTasks.available ? context.crmTasks.overdue : 0,
      modoPiecesPerMonth: context.modo.piecesPerMonth,
      modoPiecesAwaitingApproval: 0,
    })

    await logMayaAction(
      user.id,
      'weekly_review_generated',
      { week: week.label, consultations_done: consultationsDone, followups_pending: context.crmTasks.pending },
      1,
    )

    return staffJson({
      success: true,
      review: {
        week: week.label,
        text: review,
        consultationsDone,
        consultationsScheduled: scheduled.count || 0,
        followupsPending: context.crmTasks.available ? context.crmTasks.pending : 0,
        followupsOverdue: context.crmTasks.available ? context.crmTasks.overdue : 0,
        modoPiecesPerMonth: context.modo.piecesPerMonth,
      },
      note: 'Rascunho gerado dentro do portal — nada foi enviado. Para receber toda sexta às 18h, agende via Netlify Scheduled Function ou cron externo (ver SQL_MAYA_NIVEL2_V1.sql).',
    })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'weekly_review_unavailable'
    console.error('[Staff weekly-review]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
