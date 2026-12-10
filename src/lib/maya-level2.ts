// Maya Nível 2 — motor de delegação (Fase 1 do ecossistema, §8.2 da proposta).
// Funções puras + constantes. Nada aqui toca rede, banco ou segredo — as
// rotas em /api/staff/* fazem o I/O e usam estas regras.
//
// A escada de autoridade (§8.2):
// - Nível 1 — Prepara: rascunhos com aprovação de 1 toque (já existe, PR #30).
// - Nível 2 — Executa dentro da casa: SÓ ações internas, reversíveis e de
//   baixo risco, dentro de uma delegação explícita com teto — e tudo fica
//   registrado em professional_maya_actions.
// - Regra permanente (não é fase): NADA externo sai sem aprovação do
//   profissional — WhatsApp, e-mail, publicação, agendamento, assinatura,
//   cobrança. O Nível 2 nunca envia nada para fora.
//
// Uma Maya por produto (§8.3): todo o contexto, memória e delegação têm
// escopo por profissional + produto (MAYA_PRODUCT = 'mydatamed'). O que a
// Maya do MyDataMed sabe não vaza para a do NexJud e vice-versa.

export const MAYA_PRODUCT = 'mydatamed'

/** Teto padrão de follow-ups criados por dia no Nível 2 (§8.5, decisão 10). */
export const MAYA_LEVEL2_DAILY_FOLLOWUP_CAP = 5

/** Teto máximo aceito na delegação (a rota valida 1..10). */
export const MAYA_LEVEL2_DAILY_FOLLOWUP_CAP_MAX = 10

export type MayaDelegation = {
  level: 1 | 2
  dailyFollowupCap: number
  memoryOptIn: boolean
  revokedAt: string | null
}

export const DEFAULT_DELEGATION: MayaDelegation = {
  level: 1,
  dailyFollowupCap: MAYA_LEVEL2_DAILY_FOLLOWUP_CAP,
  memoryOptIn: false,
  revokedAt: null,
}

/** Ações que a Maya pode executar sozinha no Nível 2 — só internas. */
export const MAYA_LEVEL2_ACTIONS = [
  'organize_crm_queue',
  'create_followup_drafts',
  'prepare_fitting_list',
  'draft_return_message',
] as const

export type MayaLevel2Action = (typeof MAYA_LEVEL2_ACTIONS)[number]

export const MAYA_LEVEL2_ACTION_LABELS: Record<MayaLevel2Action, string> = {
  organize_crm_queue: 'Organizar fila de tarefas por prazo',
  create_followup_drafts: 'Criar rascunhos de follow-up pós-consulta',
  prepare_fitting_list: 'Preparar lista de encaixes da semana',
  draft_return_message: 'Preencher rascunho de mensagem de retorno',
}

/** Tipos de ação registrados em professional_maya_actions. */
export type MayaActionKind =
  | 'delegation_granted'
  | 'delegation_revoked'
  | 'delegation_updated'
  | 'briefing_generated'
  | 'task_queue_organized'
  | 'followup_draft_created'
  | 'fitting_list_prepared'
  | 'return_message_drafted'
  | 'weekly_review_generated'
  | 'modo_piece_draft_created'
  | 'memory_updated'
  | 'memory_cleared'

export type MayaActionRecord = {
  id: string
  action: string
  detail: Record<string, unknown>
  delegationLevel: number
  createdAt: string
}

/** Chaves de memória permitidas (allowlist). Nunca conteúdo clínico. */
export const MAYA_MEMORY_KEYS = ['clinic_tone', 'preferences'] as const
export type MayaMemoryKey = (typeof MAYA_MEMORY_KEYS)[number]

export const MAYA_MEMORY_KEY_LABELS: Record<MayaMemoryKey, string> = {
  clinic_tone: 'Tom da clínica',
  preferences: 'Preferências do profissional',
}

export type MayaMemoryEntry = { key: string; value: string; updatedAt: string }

export function isLevel2(delegation: MayaDelegation | null | undefined): boolean {
  return delegation?.level === 2
}

// ---------------------------------------------------------------------------
// Fila de tarefas organizada (ação interna, reversível): vencidas primeiro,
// depois por prazo; sem prazo por último. Não muda nada no banco — só ordena.
// ---------------------------------------------------------------------------

export type QueueTask = {
  id: string
  title: string
  taskType: string | null
  dueAt: string | null
  status: string | null
}

export function organizeTaskQueue(tasks: QueueTask[], nowIso: string): QueueTask[] {
  return [...tasks].sort((a, b) => {
    const aOverdue = a.dueAt ? a.dueAt < nowIso : false
    const bOverdue = b.dueAt ? b.dueAt < nowIso : false
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1
    if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt)
    if (a.dueAt) return -1
    if (b.dueAt) return 1
    return a.title.localeCompare(b.title)
  })
}

// ---------------------------------------------------------------------------
// Revisão da semana (rotina estilo Dot): texto puro a partir de contagens.
// Só metadados operacionais — nenhuma contagem aqui é conteúdo clínico.
// ---------------------------------------------------------------------------

export type WeeklyReviewInput = {
  weekLabel: string
  consultationsDone: number
  consultationsScheduled: number
  followupsPending: number
  followupsOverdue: number
  modoPiecesPerMonth: number | null
  modoPiecesAwaitingApproval: number
}

export function formatWeeklyReview(input: WeeklyReviewInput): string {
  const lines = [
    `Sua semana (${input.weekLabel}): ${input.consultationsDone} ${input.consultationsDone === 1 ? 'consulta realizada' : 'consultas realizadas'}, ${input.consultationsScheduled} agendada(s) para os próximos dias.`,
    `${input.followupsPending} follow-up(s) pendente(s)${input.followupsOverdue > 0 ? `, ${input.followupsOverdue} vencido(s)` : ''}.`,
  ]
  if (input.modoPiecesPerMonth !== null) {
    lines.push(
      `Modo: ${input.modoPiecesPerMonth} peças/mês no seu plano${input.modoPiecesAwaitingApproval > 0 ? `, ${input.modoPiecesAwaitingApproval} aguardando sua aprovação` : ', nenhuma peça aguardando aprovação'}.`,
    )
  }
  return lines.join('\n')
}

/** Conta quantos follow-ups a Maya já criou hoje (para o teto diário). */
export function countFollowupDraftsToday(actions: { action: string; createdAt: string }[], todayIso: string): number {
  const day = todayIso.slice(0, 10)
  return actions.filter((a) => a.action === 'followup_draft_created' && a.createdAt.slice(0, 10) === day).length
}

/** Início (segunda) e fim (domingo) da semana atual, em ISO. */
export function currentWeekBounds(now = new Date()): { start: string; end: string; label: string } {
  const day = now.getDay() // 0 = domingo
  const monday = new Date(now)
  monday.setDate(now.getDate() - ((day + 6) % 7))
  monday.setHours(0, 0, 0, 0)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  sunday.setHours(23, 59, 59, 999)
  const fmt = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  return { start: monday.toISOString(), end: sunday.toISOString(), label: `${fmt(monday)} a ${fmt(sunday)}` }
}
