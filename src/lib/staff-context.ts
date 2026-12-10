// Contexto só-leitura da Maya (Fase 1 — expansão, Nível 1).
// Monta o contexto operacional do profissional logado a partir de dados que
// JÁ EXISTEM no portal. Regras duras (proposta §6, sempre):
// - NUNCA conteúdo clínico: anamnese, hipótese, CID, conduta, notas,
//   prontuário, exames, medicamentos e alertas clínicos ficam FORA.
//   Só metadados operacionais: data, hora, título, prazo, status, contagens.
// - Cada fonte é best-effort: se a tabela ainda não existir no Supabase, a
//   seção volta { available: false } e o resto do contexto continua.
// - Handoffs do SmartBots: só id + created_at. O payload do evento pode
//   conter a mensagem do paciente (inclusive sintoma relatado) e NUNCA entra.
// - Assinaturas: só contagem por tipo de documento + status. Título e corpo
//   do documento ficam fora (podem conter conteúdo clínico).
// - A agenda é a mesma fonte da página /agenda (tabela
//   professional_appointments, alimentada pelo Cal.com): hora, título, nome
//   do paciente e status — sem motivo/observações.

import { getSupabaseAdmin } from '@/lib/supabase-server'
import { MODO_PLAN_PIECES } from '@/lib/modo'
import { SMARTBOTS_QUOTA } from '@/lib/smartbots'
import type { SupabaseClient } from '@supabase/supabase-js'

export type StaffAgendaItem = {
  startsAt: string
  title: string | null
  patientName: string | null
  status: string | null
}

export type StaffCrmTaskItem = {
  id: string
  title: string
  taskType: string | null
  dueAt: string | null
  status: string | null
}

export type StaffContext = {
  generatedAt: string
  professional: { id: string; specialty: string | null }
  agendaToday: { available: boolean; count: number; items: StaffAgendaItem[] }
  crmTasks: { available: boolean; pending: number; overdue: number; items: StaffCrmTaskItem[] }
  handoffs: { available: boolean; pending: number; items: { id: string; createdAt: string }[] }
  modo: { available: boolean; planCode: string | null; piecesPerMonth: number | null }
  smartbots: {
    available: boolean
    status: string | null
    whatsappStatus: string | null
    quotaResponsesPerMonth: number | null
  }
  signatures: { available: boolean; pending: number; byType: Record<string, number> }
}

function dayBounds(offsetDays: number): { start: string; end: string } {
  const start = new Date()
  start.setDate(start.getDate() + offsetDays)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start: start.toISOString(), end: end.toISOString() }
}

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn()
  } catch {
    return fallback
  }
}

/** Monta o contexto operacional só-leitura do profissional. */
export async function buildStaffContext(userId: string): Promise<StaffContext> {
  const admin: SupabaseClient = getSupabaseAdmin()
  const today = dayBounds(0)
  const nowIso = new Date().toISOString()

  const [specialty, agenda, crm, handoffs, plan, smartbotsModule, signatures] = await Promise.all([
    safe(async () => {
      const { data } = await admin
        .from('professionals')
        .select('specialty')
        .eq('user_id', userId)
        .maybeSingle()
      return (data?.specialty as string | null) || null
    }, null),
    safe(async () => {
      const { data, error } = await admin
        .from('professional_appointments')
        .select('starts_at, title, patient_name, status')
        .eq('professional_user_id', userId)
        .gte('starts_at', today.start)
        .lt('starts_at', today.end)
        .order('starts_at', { ascending: true })
        .limit(50)
      if (error) throw error
      const items: StaffAgendaItem[] = (data || []).map((row: Record<string, unknown>) => ({
        startsAt: String(row.starts_at || ''),
        title: (row.title as string | null) || null,
        patientName: (row.patient_name as string | null) || null,
        status: (row.status as string | null) || null,
      }))
      return { available: true, count: items.length, items }
    }, { available: false, count: 0, items: [] as StaffAgendaItem[] }),
    safe(async () => {
      const { data, error } = await admin
        .from('professional_crm_tasks')
        .select('id, title, task_type, due_at, status')
        .eq('professional_user_id', userId)
        .neq('status', 'done')
        .order('due_at', { ascending: true, nullsFirst: false })
        .limit(50)
      if (error) throw error
      const items: StaffCrmTaskItem[] = (data || []).map((row: Record<string, unknown>) => ({
        id: String(row.id),
        title: String(row.title || ''),
        taskType: (row.task_type as string | null) || null,
        dueAt: (row.due_at as string | null) || null,
        status: (row.status as string | null) || null,
      }))
      return {
        available: true,
        pending: items.length,
        overdue: items.filter((item) => item.dueAt && item.dueAt < nowIso).length,
        items,
      }
    }, { available: false, pending: 0, overdue: 0, items: [] as StaffCrmTaskItem[] }),
    safe(async () => {
      const { data, error } = await admin
        .from('automation_events')
        .select('id, created_at')
        .eq('source_app', 'smartbots')
        .eq('professional_id', userId)
        .eq('event_type', 'smartbot.handoff_requested')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(20)
      if (error) throw error
      return {
        available: true,
        pending: (data || []).length,
        items: (data || []).map((row: Record<string, unknown>) => ({
          id: String(row.id),
          createdAt: String(row.created_at || ''),
        })),
      }
    }, { available: false, pending: 0, items: [] as { id: string; createdAt: string }[] }),
    safe(async () => {
      const { data } = await admin
        .from('professional_commercial_subscriptions')
        .select('plan_code')
        .eq('professional_user_id', userId)
        .maybeSingle()
      return (data?.plan_code as string | null) || null
    }, null),
    safe(async () => {
      const { data } = await admin
        .from('professional_smartbots_modules')
        .select('status, whatsapp_status')
        .eq('professional_user_id', userId)
        .maybeSingle()
      return data
        ? {
            status: (data.status as string | null) || null,
            whatsappStatus: (data.whatsapp_status as string | null) || null,
          }
        : null
    }, null),
    safe(async () => {
      const { data, error } = await admin
        .from('professional_clinical_documents')
        .select('document_type, status')
        .eq('professional_user_id', userId)
        .eq('status', 'pending_signature')
        .limit(100)
      if (error) throw error
      const byType: Record<string, number> = {}
      for (const row of data || []) {
        const key = String((row as Record<string, unknown>).document_type || 'documento')
        byType[key] = (byType[key] || 0) + 1
      }
      return { available: true, pending: (data || []).length, byType }
    }, { available: false, pending: 0, byType: {} as Record<string, number> }),
  ])

  const planCode = plan || 'free'
  return {
    generatedAt: nowIso,
    professional: { id: userId, specialty },
    agendaToday: agenda,
    crmTasks: crm,
    handoffs,
    modo: {
      available: plan !== null,
      planCode: plan,
      piecesPerMonth: MODO_PLAN_PIECES[planCode] ?? null,
    },
    smartbots: {
      available: smartbotsModule !== null,
      status: smartbotsModule?.status || null,
      whatsappStatus: smartbotsModule?.whatsappStatus || null,
      quotaResponsesPerMonth: SMARTBOTS_QUOTA[planCode]?.responsesPerMonth ?? null,
    },
    signatures,
  }
}

// ---------------------------------------------------------------------------
// Briefing do dia (padrão getAttentionFeed da Nexa, proposta §5):
// itens só-leitura, contexto mínimo, ordenados por prazo, máx. 12, sem
// conteúdo sensível. Só aparece 1x ao abrir o /consultorio — sem interrupção
// no meio do dia.
// ---------------------------------------------------------------------------

export type BriefingItem = {
  id: string
  kind: 'agenda' | 'free_slot' | 'crm_overdue' | 'crm_due' | 'handoff' | 'signature' | 'modo' | 'smartbots'
  title: string
  detail: string
  href: string
  dueAt: string | null
}

export function buildBriefing(ctx: StaffContext): BriefingItem[] {
  const items: BriefingItem[] = []
  const now = new Date()
  const tomorrowEnd = new Date(now)
  tomorrowEnd.setDate(tomorrowEnd.getDate() + 1)
  tomorrowEnd.setHours(23, 59, 59, 999)

  if (ctx.agendaToday.available) {
    if (ctx.agendaToday.count === 0) {
      items.push({
        id: 'free-day',
        kind: 'free_slot',
        title: 'Dia sem consultas',
        detail: 'Agenda livre hoje — quer abrir para encaixe?',
        href: '/agenda',
        dueAt: null,
      })
    } else {
      const first = ctx.agendaToday.items[0]
      const firstTime = first?.startsAt
        ? new Date(first.startsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : ''
      items.push({
        id: 'agenda-today',
        kind: 'agenda',
        title: `Hoje: ${ctx.agendaToday.count} ${ctx.agendaToday.count === 1 ? 'consulta' : 'consultas'}`,
        detail: first ? `Primeira às ${firstTime}${first.patientName ? ` — ${first.patientName}` : ''}.` : 'Veja os horários do dia.',
        href: '/agenda',
        dueAt: first?.startsAt || null,
      })
    }
  }

  if (ctx.crmTasks.available && ctx.crmTasks.overdue > 0) {
    const firstOverdue = ctx.crmTasks.items.find((item) => item.dueAt && item.dueAt < ctx.generatedAt)
    items.push({
      id: 'crm-overdue',
      kind: 'crm_overdue',
      title: `${ctx.crmTasks.overdue} ${ctx.crmTasks.overdue === 1 ? 'follow-up vencido' : 'follow-ups vencidos'}`,
      detail: firstOverdue ? `Ex.: “${firstOverdue.title}”.` : 'Revise as tarefas vencidas do CRM.',
      href: '/crm',
      dueAt: firstOverdue?.dueAt || null,
    })
  }
  if (ctx.crmTasks.available) {
    const dueSoon = ctx.crmTasks.items.filter(
      (item) => item.dueAt && item.dueAt >= ctx.generatedAt && new Date(item.dueAt) <= tomorrowEnd,
    )
    if (dueSoon.length > 0) {
      items.push({
        id: 'crm-due',
        kind: 'crm_due',
        title: `${dueSoon.length} ${dueSoon.length === 1 ? 'tarefa vence' : 'tarefas vencem'} até amanhã`,
        detail: `Ex.: “${dueSoon[0].title}”.`,
        href: '/crm',
        dueAt: dueSoon[0].dueAt,
      })
    }
  }

  if (ctx.handoffs.available && ctx.handoffs.pending > 0) {
    items.push({
      id: 'handoff',
      kind: 'handoff',
      title: `${ctx.handoffs.pending} ${ctx.handoffs.pending === 1 ? 'handoff aguarda' : 'handoffs aguardam'} humano`,
      detail: 'Paciente pediu atendimento humano no WhatsApp.',
      href: '/whatsapp',
      dueAt: ctx.handoffs.items[0]?.createdAt || null,
    })
  }

  if (ctx.signatures.available && ctx.signatures.pending > 0) {
    items.push({
      id: 'signatures',
      kind: 'signature',
      title: `${ctx.signatures.pending} ${ctx.signatures.pending === 1 ? 'documento aguarda' : 'documentos aguardam'} assinatura`,
      detail: Object.entries(ctx.signatures.byType)
        .map(([type, count]) => `${count} ${type}`)
        .join(', '),
      href: '/assinaturas',
      dueAt: null,
    })
  }

  if (ctx.smartbots.available && ctx.smartbots.status) {
    if (ctx.smartbots.status === 'active_pending_provisioning') {
      items.push({
        id: 'smartbots-pending',
        kind: 'smartbots',
        title: 'SmartBots aguardando provisionamento',
        detail: 'Bot registrado; falta concluir a conexão do número.',
        href: '/whatsapp',
        dueAt: null,
      })
    } else if (ctx.smartbots.status === 'draft' || ctx.smartbots.status === 'waitlist') {
      items.push({
        id: 'smartbots-draft',
        kind: 'smartbots',
        title: ctx.smartbots.status === 'waitlist' ? 'SmartBots na fila de espera do número' : 'WhatsApp ainda não ativado',
        detail: 'Ative o bot em 3 passos — nada é contratado sem você saber.',
        href: '/whatsapp',
        dueAt: null,
      })
    }
  }

  if (ctx.modo.available && ctx.modo.piecesPerMonth !== null && ctx.modo.piecesPerMonth > 0) {
    items.push({
      id: 'modo-credits',
      kind: 'modo',
      title: `Modo: ${ctx.modo.piecesPerMonth} peças/mês no seu plano`,
      detail: 'Peças aprovadas por você, com selo “powered by Modo”.',
      href: '/modo',
      dueAt: null,
    })
  }

  items.sort((a, b) => {
    if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt)
    if (a.dueAt) return -1
    if (b.dueAt) return 1
    return 0
  })
  return items.slice(0, 12)
}

// ---------------------------------------------------------------------------
// Base de conhecimento do portal (texto curado, sem dado novo).
// É o que a assistente usa para ensinar as features; vai junto no payload
// da /api/staff/assistant quando a função mydatamed-assistant existir.
// ---------------------------------------------------------------------------

export const MYDATAMED_KNOWLEDGE = [
  'MyDataMed — portal do profissional. A Maya apoia a OPERAÇÃO do consultório; nunca diagnostica, receita, avalia sintoma, interpreta exame ou sugere conduta clínica. Dúvida clínica é do profissional (apontar a Consulta Assistida, sem opinar).',
  'Agenda: a fonte oficial é o Cal.com. Consulta 60 min, Retorno 30 min, seg–sex 9h–18h, sáb 9h–13h. A página /agenda mostra os agendamentos do portal (tabela professional_appointments).',
  'SmartBots / WhatsApp: ativação em 3 passos na página /whatsapp — 1) conectar o número da clínica (Kapso; sem número livre, entra na fila de espera; nada é contratado sem o profissional saber), 2) conectar a agenda Cal.com, 3) revisar as 5 respostas padrão e ligar o bot. O bot nunca diagnostica nem prescreve; diante de sinal de urgência usa o script de bandeira vermelha (ligar 192 / pronto-socorro). Handoff: quando o paciente pede uma pessoa, o bot passa para a recepção.',
  'CRM: página /crm. Tarefas: lembrete, follow-up, pós-consulta, pagamento, documento, manual. A Maya só cria tarefa depois do “pode salvar” do profissional.',
  'Modo (marketing): 1 crédito = 1 peça. Peças por mês: Essencial 0, Profissional 12, Clínica 28. Selo “powered by Modo”. Nada publica sem aprovação do profissional; a publicação direta no Instagram ainda depende da liberação do Meta.',
  'DocWallet / assinaturas: assinar documentos na página /assinaturas. Receita de tarja preta (controlado) devolve 409 e vai para o ClickSign. A Maya nunca assina sozinha.',
  'Planos: Essencial R$ 97, Profissional R$ 197, Clínica R$ 397 por mês. SmartBots incluído no Profissional e na Clínica; no Essencial é add-on.',
  'Consulta Assistida (/consulta-assistida e /copiloto): apoio à consulta com IA + transcrição. A Maya pode apontar que existe um rascunho, mas nunca resume, interpreta ou sugere conteúdo clínico.',
].join('\n')
