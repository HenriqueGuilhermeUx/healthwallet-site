// POST /api/staff/delegate — executar uma ação delegada (Nível 2).
// Fase 1 — Maya Nível 2 (§8.2/§8.4 da proposta).
//
// SÓ roda com delegação de Nível 2 ativa; sem ela, 403 delegation_required
// e a Maya continua no Nível 1 (só prepara rascunhos com aprovação).
// Ações permitidas — só internas, reversíveis e de baixo risco:
//  - organize_crm_queue: ordena a fila de tarefas por prazo (só ordena,
//    não muda nada no banco).
//  - create_followup_drafts: cria tarefas de follow-up pós-consulta COMO
//    RASCUNHO VISÍVEL (metadata is_draft: true, status pending) a partir
//    das consultas marcadas como realizadas nos últimos 7 dias — só
//    metadados operacionais (id + data), sem nome de paciente e sem nenhum
//    conteúdo clínico. Teto diário da delegação (padrão 5/dia); acima do
//    teto, 409 daily_cap_reached.
//  - prepare_fitting_list: dias da semana sem consultas (lista de encaixes).
//  - draft_return_message: preenche o rascunho da mensagem de retorno
//    (texto, usando o tom da clínica quando a memória está com opt-in).
// Tudo fica registrado em professional_maya_actions.
// NADA externo: nenhuma destas ações envia WhatsApp, e-mail, agenda,
// assina, cobra ou publica — isso continua exigindo a aprovação do
// profissional na tela do portal. Sem token → 401.

import { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { logMayaAction } from '@/lib/maya-actions'
import {
  countFollowupDraftsToday,
  currentWeekBounds,
  isLevel2,
  MAYA_LEVEL2_ACTIONS,
  MAYA_PRODUCT,
  organizeTaskQueue,
  type MayaLevel2Action,
  type QueueTask,
} from '@/lib/maya-level2'
import type { SupabaseClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch {
    return fallback
  }
}

async function getDelegation(admin: SupabaseClient, userId: string): Promise<{ level: 1 | 2; dailyFollowupCap: number; memoryOptIn: boolean; revokedAt: string | null }> {
  const { data } = await admin
    .from('professional_maya_delegation')
    .select('level, daily_followup_cap, memory_opt_in, revoked_at')
    .eq('professional_user_id', userId)
    .eq('product', MAYA_PRODUCT)
    .maybeSingle()
  const row = data as Record<string, unknown> | null
  return {
    level: row?.level === 2 ? 2 : 1,
    dailyFollowupCap: typeof row?.daily_followup_cap === 'number' ? (row.daily_followup_cap as number) : 5,
    memoryOptIn: row?.memory_opt_in === true,
    revokedAt: (row?.revoked_at as string | null) || null,
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const body = await req.json().catch(() => ({}))
    const task = String(body?.task || '')
    if (!(MAYA_LEVEL2_ACTIONS as readonly string[]).includes(task)) {
      return staffJson({ success: false, error: 'invalid_task' }, 400)
    }

    const admin = getSupabaseAdmin()
    const delegation = await getDelegation(admin, user.id)
    if (!isLevel2(delegation)) {
      return staffJson({ success: false, error: 'delegation_required' }, 403)
    }
    const action = task as MayaLevel2Action
    const nowIso = new Date().toISOString()

    if (action === 'organize_crm_queue') {
      const { data, error } = await admin
        .from('professional_crm_tasks')
        .select('id, title, task_type, due_at, status')
        .eq('professional_user_id', user.id)
        .neq('status', 'done')
        .order('due_at', { ascending: true, nullsFirst: false })
        .limit(50)
      if (error) return staffJson({ success: false, error: 'delegate_unavailable' }, 503)
      const tasks: QueueTask[] = (data || []).map((row: Record<string, unknown>) => ({
        id: String(row.id),
        title: String(row.title || ''),
        taskType: (row.task_type as string | null) || null,
        dueAt: (row.due_at as string | null) || null,
        status: (row.status as string | null) || null,
      }))
      const ordered = organizeTaskQueue(tasks, nowIso)
      await logMayaAction(user.id, 'task_queue_organized', { count: ordered.length }, 2)
      return staffJson({ success: true, task: action, ordered })
    }

    if (action === 'create_followup_drafts') {
      // Teto diário: quantos follow-ups a Maya já criou hoje.
      const { data: todayActions } = await admin
        .from('professional_maya_actions')
        .select('action, created_at')
        .eq('professional_user_id', user.id)
        .eq('product', MAYA_PRODUCT)
        .eq('action', 'followup_draft_created')
        .gte('created_at', nowIso.slice(0, 10))
      const createdToday = countFollowupDraftsToday(
        ((todayActions || []) as Record<string, unknown>[]).map((row) => ({
          action: String(row.action || ''),
          createdAt: String(row.created_at || ''),
        })),
        nowIso,
      )
      const remaining = delegation.dailyFollowupCap - createdToday
      if (remaining <= 0) {
        return staffJson({ success: false, error: 'daily_cap_reached', cap: delegation.dailyFollowupCap }, 409)
      }

      // Consultas realizadas nos últimos 7 dias — só id + data (metadados).
      const professional = await safe(async () => {
        const { data } = await admin
          .from('professionals')
          .select('id')
          .eq('user_id', user.id)
          .maybeSingle()
        return (data as Record<string, unknown> | null)?.id as string | null
      }, null)
      if (!professional) return staffJson({ success: false, error: 'delegate_unavailable' }, 503)

      const sevenDaysAgo = new Date()
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)
      const { data: consultations, error: consultError } = await admin
        .from('consultations')
        .select('id, data_consulta')
        .eq('medico_id', professional)
        .eq('status', 'realizada')
        .gte('data_consulta', sevenDaysAgo.toISOString().slice(0, 10))
        .order('data_consulta', { ascending: false })
        .limit(20)
      if (consultError) return staffJson({ success: false, error: 'delegate_unavailable' }, 503)

      // Já existe rascunho da Maya para essa consulta? Não duplicar.
      const existingIds = await safe(async () => {
        const { data } = await admin
          .from('professional_crm_tasks')
          .select('metadata')
          .eq('professional_user_id', user.id)
          .eq('metadata->>created_by', 'maya')
          .eq('metadata->>is_draft', 'true')
        return new Set(
          ((data || []) as Record<string, unknown>[])
            .map((row) => (row.metadata as Record<string, unknown> | null)?.consultation_id)
            .filter((id): id is string => typeof id === 'string'),
        )
      }, new Set<string>())

      const candidates = ((consultations || []) as Record<string, unknown>[])
        .filter((row) => typeof row.id === 'string' && !existingIds.has(row.id as string))
        .slice(0, remaining)

      const created: { id: string; title: string; dueAt: string | null }[] = []
      for (const row of candidates) {
        const consultDate = String(row.data_consulta || '').slice(0, 10)
        const due = new Date()
        due.setDate(due.getDate() + 2)
        const { data: inserted, error: insertError } = await admin
          .from('professional_crm_tasks')
          .insert({
            professional_user_id: user.id,
            task_type: 'post_consultation',
            title: `Follow-up pós-consulta — ${consultDate ? new Date(`${consultDate}T12:00:00`).toLocaleDateString('pt-BR') : 'sem data'}`,
            description: 'Rascunho criado pela Maya (Nível 2). Revise o título e o prazo antes de executar — nada foi enviado.',
            due_at: due.toISOString().slice(0, 10),
            channel: 'manual',
            status: 'pending',
            metadata: {
              created_by: 'maya',
              delegation_level: 2,
              is_draft: true,
              approved_by_professional: false,
              consultation_id: row.id,
            },
          })
          .select('id, title, due_at')
          .single()
        if (insertError || !inserted) continue
        created.push({
          id: String((inserted as Record<string, unknown>).id),
          title: String((inserted as Record<string, unknown>).title || ''),
          dueAt: ((inserted as Record<string, unknown>).due_at as string | null) || null,
        })
        await logMayaAction(
          user.id,
          'followup_draft_created',
          { task_id: created[created.length - 1].id, consultation_id: row.id, consultation_date: consultDate },
          2,
        )
      }
      return staffJson({ success: true, task: action, created, cap: delegation.dailyFollowupCap, createdToday: createdToday + created.length })
    }

    if (action === 'prepare_fitting_list') {
      const week = currentWeekBounds()
      const { data, error } = await admin
        .from('professional_appointments')
        .select('starts_at')
        .eq('professional_user_id', user.id)
        .gte('starts_at', week.start)
        .lte('starts_at', week.end)
        .limit(100)
      if (error) return staffJson({ success: false, error: 'delegate_unavailable' }, 503)
      const busyDays = new Set(
        ((data || []) as Record<string, unknown>[]).map((row) => String(row.starts_at || '').slice(0, 10)),
      )
      const freeDays: string[] = []
      const cursor = new Date(week.start)
      while (cursor <= new Date(week.end)) {
        const day = cursor.getDay()
        // seg–sáb são dias de atendimento (domingo fora).
        if (day !== 0) {
          const iso = cursor.toISOString().slice(0, 10)
          if (!busyDays.has(iso)) freeDays.push(iso)
        }
        cursor.setDate(cursor.getDate() + 1)
      }
      await logMayaAction(user.id, 'fitting_list_prepared', { week: week.label, free_days: freeDays.length }, 2)
      return staffJson({ success: true, task: action, week: week.label, freeDays })
    }

    // draft_return_message
    const tone = delegation.memoryOptIn
      ? await safe(async () => {
          const { data } = await admin
            .from('professional_maya_memory')
            .select('value')
            .eq('professional_user_id', user.id)
            .eq('product', MAYA_PRODUCT)
            .eq('key', 'clinic_tone')
            .maybeSingle()
          return ((data as Record<string, unknown> | null)?.value as string | null) || null
        }, null)
      : null
    const draft =
      'Olá! Passando para saber como você está após a consulta. Qualquer dúvida, responda aqui que a nossa equipe retorna. Até breve!'
    const text = tone ? `${draft}\n\n(Tom da clínica: ${tone})` : draft
    await logMayaAction(user.id, 'return_message_drafted', { used_clinic_tone: Boolean(tone) }, 2)
    return staffJson({ success: true, task: action, draft: text })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'delegate_unavailable'
    console.error('[Staff delegate]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
