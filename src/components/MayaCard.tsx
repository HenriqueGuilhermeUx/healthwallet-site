'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { answerLocally, type MayaDraft } from '@/lib/maya-local'
import type { BriefingItem, StaffContext } from '@/lib/staff-context'
import {
  DEFAULT_DELEGATION,
  MAYA_LEVEL2_ACTION_LABELS,
  MAYA_MEMORY_KEY_LABELS,
  type MayaActionRecord,
  type MayaDelegation,
  type MayaLevel2Action,
  type MayaMemoryEntry,
} from '@/lib/maya-level2'
import {
  Bot,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardList,
  Copy,
  Loader2,
  Megaphone,
  MessageCircle,
  Send,
  Sparkles,
} from 'lucide-react'

// Maya — agente do consultório (Fase 1 do ecossistema, expansão Nível 1).
// A mesma caixa do /consultorio e da /agenda agora conversa:
// pergunta → contexto operacional + base de conhecimento → resposta.
// - Busca de horário na web continua pelo gateway Staff (PR #29), com o
//   fluxo de consentimento: sem consentimento o gateway responde
//   needs_confirmation e a UI pede o "Confirmar e pesquisar".
// - Chat: POST /api/staff/assistant → função mydatamed-assistant no
//   smart-bot-staff. Se a assistente não estiver configurada (503
//   assistant_not_configured) ou estiver indisponível (502
//   assistant_unavailable), o card responde em modo local (contexto da
//   /api/staff/context + base de conhecimento curada, sem dado novo) E
//   mostra um aviso visível dizendo isso — nunca falha silenciosa: o
//   profissional precisa distinguir "Maya conversacional" de "modo local".
// - Briefing do dia: ao abrir o /consultorio, 1x, itens só-leitura (padrão
//   getAttentionFeed da Nexa), máx. 12, sem conteúdo sensível.
// - Nível 1: a Maya prepara rascunhos (tarefa CRM, resposta padrão do
//   SmartBots, brief da Modo) e NADA é salvo/enviado sem o toque de
//   aprovação do profissional no card.
// - A Maya não diagnostica, não receita e não vê dados clínicos — só a
//   mensagem digitada aqui + metadados operacionais do próprio consultório.

const ERROR_LABELS: Record<string, string> = {
  unauthorized: 'Sessão expirada — entre novamente.',
  unsupported_scope: 'Essa ação ainda não é suportada pela Maya.',
  message_required: 'Digite o que você quer perguntar.',
  not_configured: 'Maya ainda não configurada — fale com o suporte.',
  staff_capability_unavailable: 'Maya indisponível no momento — tente de novo.',
  assistant_not_configured: 'Assistente conversacional ainda não ligada.',
  assistant_unavailable: 'Maya indisponível no momento — tente de novo.',
  assistant_daily_limit_reached: 'Você atingiu o limite diário de mensagens da Maya. Tente novamente amanhã.',
  assistant_usage_store_unavailable: 'Maya temporariamente indisponível — tente novamente em instantes.',
  context_unavailable: 'Não consegui ler o contexto do consultório agora.',
  title_required: 'Informe o título da tarefa.',
  task_create_failed: 'Não consegui criar a tarefa — tente de novo.',
  delegation_required: 'Ative o Nível 2 nas configurações da Maya para essa ação.',
  daily_cap_reached: 'Teto diário de follow-ups da Maya atingido — revise os rascunhos criados.',
  bridge_not_configured: 'Bridge da Modo não configurado — copiei o brief para você colar no /modo.',
  bridge_unavailable: 'Bridge da Modo indisponível — copiei o brief para você colar no /modo.',
  brief_required: 'Falta o tema ou o brief da peça.',
  delegation_unavailable: 'Delegação indisponível — rode o SQL_MAYA_NIVEL2_V1.sql no Supabase.',
  actions_unavailable: 'Não consegui ler o registro de ações agora.',
  memory_unavailable: 'Memória indisponível — rode o SQL_MAYA_NIVEL2_V1.sql no Supabase.',
  memory_opt_in_required: 'Ative a memória da Maya antes de salvar.',
  delegate_unavailable: 'Não consegui executar essa ação agora — tente de novo.',
  weekly_review_unavailable: 'Não consegui gerar a revisão da semana agora.',
}

// Aviso honesto quando o chat cai para o modo local. Sem isto, um erro da
// assistente (chave, header, upstream) parecia uma resposta normal da Maya.
const LOCAL_FALLBACK_NOTICES: Record<string, string> = {
  assistant_not_configured:
    'Assistente conversacional ainda não ligada — respondi em modo local, só com a agenda, o CRM e a base do portal.',
  assistant_unavailable:
    'Maya conversacional indisponível no momento — respondi em modo local, só com a agenda, o CRM e a base do portal. Tente de novo em instantes.',
  assistant_daily_limit_reached:
    'Você atingiu o limite diário de mensagens da Maya — respondi em modo local, só com a agenda, o CRM e a base do portal. O limite renova amanhã.',
}

const TASK_TYPE_OPTIONS = [
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'reminder', label: 'Lembrete' },
  { value: 'post_consultation', label: 'Pós-consulta' },
  { value: 'payment', label: 'Pagamento' },
  { value: 'document', label: 'Documento' },
  { value: 'manual', label: 'Manual' },
]

type StaffOption = {
  provider?: string
  date?: string
  time?: string
  location?: string
  bookingUrl?: string
  [key: string]: unknown
}

type ChatMessage = {
  role: 'user' | 'maya'
  text: string
  draft?: MayaDraft
  options?: StaffOption[]
  links?: { label: string; href: string }[]
  needsConsent?: boolean
}

const SEARCH_HINTS = [
  'horario livre',
  'horarios livres',
  'horario disponivel',
  'horarios disponiveis',
  'vaga',
  'vagas',
  'encaixe',
  'quando tem horario',
  'tem horario',
  'disponibilidade',
]

function isAvailabilitySearch(message: string): boolean {
  const normalized = message
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
  return SEARCH_HINTS.some((hint) => normalized.includes(hint))
}

async function getToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token || null
}

async function authedFetch(path: string, init?: RequestInit): Promise<{ res: Response; payload: Record<string, unknown> }> {
  const token = await getToken()
  if (!token) throw new Error('unauthorized')
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers || {}) },
  })
  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>
  return { res, payload }
}

export default function MayaCard({ compact = false, briefing = true }: { compact?: boolean; briefing?: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [consent, setConsent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [briefingItems, setBriefingItems] = useState<BriefingItem[]>([])
  const [briefingLoading, setBriefingLoading] = useState(!compact && briefing)
  const [briefingHidden, setBriefingHidden] = useState(false)
  const [context, setContext] = useState<StaffContext | null>(null)
  const [draftState, setDraftState] = useState<Record<number, MayaDraft>>({})
  const [draftBusy, setDraftBusy] = useState<Record<number, boolean>>({})
  const [draftDone, setDraftDone] = useState<Record<number, string>>({})
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [delegation, setDelegation] = useState<MayaDelegation>(DEFAULT_DELEGATION)
  const [delegationLoaded, setDelegationLoaded] = useState(false)
  const [actionsLog, setActionsLog] = useState<MayaActionRecord[]>([])
  const [memoryInputs, setMemoryInputs] = useState<Record<string, string>>({})
  const [settingsBusy, setSettingsBusy] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  // Briefing do dia: só 1x ao abrir, no card completo (não no compacto da /agenda).
  useEffect(() => {
    if (compact || !briefing) return
    let cancelled = false
    authedFetch('/api/staff/context')
      .then(({ res, payload }) => {
        if (cancelled || !res.ok) return
        if (payload?.context) setContext(payload.context as StaffContext)
        if (Array.isArray(payload?.briefing)) setBriefingItems(payload.briefing as BriefingItem[])
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setBriefingLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [compact, briefing])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, loading])

  async function loadContext(): Promise<StaffContext | null> {
    if (context) return context
    try {
      const { res, payload } = await authedFetch('/api/staff/context')
      if (!res.ok || !payload?.context) return null
      const ctx = payload.context as StaffContext
      setContext(ctx)
      return ctx
    } catch {
      return null
    }
  }

  // Configurações da Maya (Nível 2): delegação, memória e registro de ações.
  async function loadSettings() {
    try {
      const { res, payload } = await authedFetch('/api/staff/delegation')
      if (res.ok && payload?.delegation) setDelegation(payload.delegation as MayaDelegation)
      setDelegationLoaded(true)
    } catch {
      setDelegationLoaded(true)
    }
    try {
      const { res, payload } = await authedFetch('/api/staff/actions?limit=20')
      if (res.ok && Array.isArray(payload?.actions)) setActionsLog(payload.actions as MayaActionRecord[])
    } catch {}
    try {
      const { res, payload } = await authedFetch('/api/staff/memory')
      if (res.ok && Array.isArray(payload?.memory)) {
        const entries = payload.memory as MayaMemoryEntry[]
        setMemoryInputs(Object.fromEntries(entries.map((e) => [e.key, e.value])))
      }
    } catch {}
  }

  function toggleSettings() {
    const next = !settingsOpen
    setSettingsOpen(next)
    if (next) void loadSettings()
  }

  async function saveDelegation(next: MayaDelegation) {
    setSettingsBusy(true)
    setError('')
    try {
      const { res, payload } = await authedFetch('/api/staff/delegation', {
        method: 'POST',
        body: JSON.stringify({ level: next.level, daily_followup_cap: next.dailyFollowupCap, memory_opt_in: next.memoryOptIn }),
      })
      if (!res.ok) throw new Error(String(payload?.error || 'delegation_unavailable'))
      setDelegation(payload.delegation as MayaDelegation)
      void loadSettings()
    } catch (err) {
      setError(ERROR_LABELS[err instanceof Error ? err.message : ''] || 'Não consegui salvar a delegação.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function saveMemory(key: string) {
    const value = (memoryInputs[key] || '').trim()
    if (!value) return
    setSettingsBusy(true)
    setError('')
    try {
      const { res, payload } = await authedFetch('/api/staff/memory', {
        method: 'POST',
        body: JSON.stringify({ key, value }),
      })
      if (!res.ok) throw new Error(String(payload?.error || 'memory_unavailable'))
      void loadSettings()
    } catch (err) {
      setError(ERROR_LABELS[err instanceof Error ? err.message : ''] || 'Não consegui salvar a memória.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function clearMemory() {
    if (!window.confirm('Apagar TODA a memória da Maya (tom da clínica e preferências)? Cada conversa volta a começar do zero.')) return
    setSettingsBusy(true)
    setError('')
    try {
      const { res, payload } = await authedFetch('/api/staff/memory', { method: 'DELETE' })
      if (!res.ok) throw new Error(String(payload?.error || 'memory_unavailable'))
      setMemoryInputs({})
      void loadSettings()
    } catch (err) {
      setError(ERROR_LABELS[err instanceof Error ? err.message : ''] || 'Não consegui apagar a memória.')
    } finally {
      setSettingsBusy(false)
    }
  }

  function pushMayaMessage(text: string) {
    setMessages((prev) => [...prev, { role: 'maya', text }])
  }

  async function runDelegated(task: MayaLevel2Action | 'weekly_review') {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      if (task === 'weekly_review') {
        const { res, payload } = await authedFetch('/api/staff/routines/weekly-review')
        if (!res.ok) throw new Error(String(payload?.error || 'weekly_review_unavailable'))
        const review = payload?.review as { text?: string } | undefined
        pushMayaMessage(`Revisão da semana (rascunho, só dentro do portal — nada enviado):\n\n${review?.text || ''}`)
        return
      }
      const { res, payload } = await authedFetch('/api/staff/delegate', {
        method: 'POST',
        body: JSON.stringify({ task }),
      })
      if (!res.ok) throw new Error(String(payload?.error || 'delegate_unavailable'))
      if (task === 'organize_crm_queue') {
        const ordered = (payload?.ordered as { title?: string; dueAt?: string | null }[] | undefined) || []
        pushMayaMessage(
          ordered.length === 0
            ? 'Fila do CRM organizada: nenhuma tarefa pendente.'
            : `Fila do CRM organizada por prazo (vencidas primeiro):\n${ordered.slice(0, 10).map((t, i) => `${i + 1}. ${t.title || 'tarefa'}${t.dueAt ? ` — vence ${new Date(t.dueAt).toLocaleDateString('pt-BR')}` : ''}`).join('\n')}`,
        )
      } else if (task === 'create_followup_drafts') {
        const created = (payload?.created as { title?: string }[] | undefined) || []
        pushMayaMessage(
          created.length === 0
            ? 'Nenhum follow-up novo para criar: sem consultas realizadas nos últimos 7 dias sem rascunho, ou teto do dia atingido.'
            : `Criei ${created.length} rascunho(s) de follow-up pós-consulta (visíveis no CRM, nada enviado):\n${created.map((c) => `• ${c.title || ''}`).join('\n')}`,
        )
      } else if (task === 'prepare_fitting_list') {
        const freeDays = (payload?.freeDays as string[] | undefined) || []
        pushMayaMessage(
          `Lista de encaixes da semana (${String(payload?.week || '')}):\n${freeDays.length ? freeDays.map((d) => `• ${new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })} — livre`).join('\n') : 'Sem dia livre nesta semana.'}`,
        )
      } else {
        pushMayaMessage(`Rascunho de mensagem de retorno (nada enviado):\n\n${String(payload?.draft || '')}`)
      }
      void loadSettings()
    } catch (err) {
      setError(ERROR_LABELS[err instanceof Error ? err.message : ''] || 'Não consegui executar essa ação.')
    } finally {
      setLoading(false)
    }
  }

  async function askAvailability(message: string, withConsent: boolean): Promise<ChatMessage | null> {
    const { res, payload } = await authedFetch('/api/staff/capabilities', {
      method: 'POST',
      body: JSON.stringify({ capability: 'web.appointment.search', message, consent: withConsent }),
    })
    if (!res.ok) {
      setError(ERROR_LABELS[String(payload?.error)] || 'Não foi possível consultar a Maya.')
      return null
    }
    if (payload?.handled === false) {
      return {
        role: 'maya',
        text: 'A busca de horário não se aplica a esse pedido — reformule como uma busca de horário ou pergunte outra coisa (ex.: “o que tenho hoje?”).',
      }
    }
    if (payload?.status === 'needs_confirmation' && payload?.confirmationKind === 'external_web_search_consent') {
      return { role: 'maya', text: String(payload?.response || ''), needsConsent: true }
    }
    return {
      role: 'maya',
      text: String(payload?.response || ''),
      options: Array.isArray(payload?.options) ? (payload.options as StaffOption[]).slice(0, 5) : [],
    }
  }

  async function ask() {
    const message = input.trim()
    if (loading || !message) return
    setError('')
    setNotice('')
    setInput('')
    setMessages((prev) => [...prev, { role: 'user', text: message }])
    setLoading(true)
    try {
      // Busca de horário continua pelo gateway Staff (PR #29).
      if (isAvailabilitySearch(message)) {
        const reply = await askAvailability(message, consent)
        if (reply) setMessages((prev) => [...prev, reply])
        return
      }

      // Chat: assistente do Staff; sem ela, modo local COM aviso visível.
      const { res, payload } = await authedFetch('/api/staff/assistant', {
        method: 'POST',
        body: JSON.stringify({ message, context }),
      })
      if (res.ok) {
        setMessages((prev) => [...prev, { role: 'maya', text: String(payload?.response || '') }])
        return
      }
      if (
        payload?.error !== 'assistant_not_configured' &&
        payload?.error !== 'assistant_unavailable' &&
        payload?.error !== 'assistant_daily_limit_reached'
      ) {
        setError(ERROR_LABELS[String(payload?.error)] || 'Não foi possível consultar a Maya.')
        return
      }
      const ctx = await loadContext()
      if (!ctx) {
        setError(ERROR_LABELS.context_unavailable)
        return
      }
      // Falha da assistente nunca é silenciosa: o modo local responde,
      // mas o aviso fica visível acima da conversa.
      setNotice(
        // No teto diário, a mensagem do Staff diz o escopo (usuário/produto).
        payload?.error === 'assistant_daily_limit_reached' &&
          typeof payload?.message === 'string' &&
          payload.message
          ? `${payload.message} Respondi em modo local, só com a agenda, o CRM e a base do portal.`
          : LOCAL_FALLBACK_NOTICES[String(payload?.error)] ||
              'Assistente conversacional indisponível — respondi em modo local.',
      )
      const local = answerLocally(message, ctx)
      setMessages((prev) => [...prev, { role: 'maya', text: local.text, draft: local.draft, links: local.links }])
    } catch (err) {
      setError(err instanceof Error && err.message === 'unauthorized' ? ERROR_LABELS.unauthorized : ERROR_LABELS.staff_capability_unavailable)
    } finally {
      setLoading(false)
    }
  }

  async function confirmSearch() {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    if (!lastUser || loading) return
    setLoading(true)
    setError('')
    try {
      const reply = await askAvailability(lastUser.text, true)
      if (reply) setMessages((prev) => [...prev, reply])
    } catch {
      setError(ERROR_LABELS.staff_capability_unavailable)
    } finally {
      setLoading(false)
    }
  }

  async function approveDraft(index: number) {
    const draft = draftState[index] ?? messages[index]?.draft
    if (!draft || draftBusy[index]) return
    setDraftBusy((prev) => ({ ...prev, [index]: true }))
    setError('')
    try {
      if (draft.kind === 'crm_task') {
        const { res, payload } = await authedFetch('/api/staff/crm-tasks', {
          method: 'POST',
          body: JSON.stringify({
            task_type: draft.taskType,
            title: draft.title,
            due_at: draft.dueAt,
            description: draft.description,
            channel: 'manual',
          }),
        })
        if (!res.ok) throw new Error(String(payload?.error || 'task_create_failed'))
        setDraftDone((prev) => ({ ...prev, [index]: 'Tarefa criada no CRM.' }))
      } else if (draft.kind === 'smartbots_answer') {
        const { res, payload } = await authedFetch('/api/smartbots/activate', {
          method: 'POST',
          body: JSON.stringify({ standard_answers: { [draft.key]: draft.text } }),
        })
        if (!res.ok) {
          throw new Error(
            res.status === 403
              ? 'O módulo WhatsApp não está disponível no seu plano atual.'
              : String(payload?.error || 'Não consegui salvar a resposta.'),
          )
        }
        setDraftDone((prev) => ({ ...prev, [index]: `Resposta “${draft.label}” salva no /whatsapp.` }))
      } else if (draft.kind === 'modo_brief') {
        // Nível 2: o brief vira rascunho de fato no bridge da Modo (só
        // rascunho, sem publicar). Sem bridge configurado (503), volta ao
        // comportamento do Nível 1: copiar o texto para o /modo.
        const { res, payload } = await authedFetch('/api/modo/pieces', {
          method: 'POST',
          body: JSON.stringify({ topic: draft.topic, brief: draft.brief }),
        })
        if (!res.ok) {
          if (payload?.error === 'bridge_not_configured' || payload?.error === 'bridge_unavailable') {
            await navigator.clipboard.writeText(draft.brief).catch(() => {})
            setDraftDone((prev) => ({ ...prev, [index]: 'Bridge da Modo não configurado — brief copiado, cole no /modo.' }))
            return
          }
          throw new Error(String(payload?.error || 'bridge_unavailable'))
        }
        setDraftDone((prev) => ({ ...prev, [index]: `Rascunho criado na Modo${payload?.pieceId ? ` (${String(payload.pieceId)})` : ''} — aprove no /modo. Nada publicado.` }))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui salvar — tente de novo.')
    } finally {
      setDraftBusy((prev) => ({ ...prev, [index]: false }))
    }
  }

  function renderDraft(msg: ChatMessage, index: number) {
    const draft = draftState[index] ?? msg.draft
    if (!draft) return null
    const done = draftDone[index]
    if (done) {
      return <p className="mt-2 text-xs font-semibold text-emerald-700">✓ {done}</p>
    }
    if (draft.kind === 'crm_task') {
      return (
        <div className="mt-3 space-y-2 rounded-xl bg-white border border-violet-200 p-3">
          <p className="text-xs font-semibold text-violet-700">RASCUNHO — tarefa CRM (nada salvo ainda)</p>
          <select
            value={draft.taskType}
            onChange={(e) => setDraftState((prev) => ({ ...prev, [index]: { ...draft, taskType: e.target.value } }))}
            className="w-full rounded-lg border border-gray-200 px-2 py-2 text-sm"
          >
            {TASK_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <input
            value={draft.title}
            onChange={(e) => setDraftState((prev) => ({ ...prev, [index]: { ...draft, title: e.target.value } }))}
            className="w-full rounded-lg border border-gray-200 px-2 py-2 text-sm"
            placeholder="Título da tarefa"
          />
          <input
            type="date"
            value={draft.dueAt || ''}
            onChange={(e) => setDraftState((prev) => ({ ...prev, [index]: { ...draft, dueAt: e.target.value || null } }))}
            className="w-full rounded-lg border border-gray-200 px-2 py-2 text-sm"
          />
          <button
            onClick={() => approveDraft(index)}
            disabled={draftBusy[index] || !draft.title.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-700 text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {draftBusy[index] ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Pode salvar
          </button>
        </div>
      )
    }
    if (draft.kind === 'smartbots_answer') {
      return (
        <div className="mt-3 space-y-2 rounded-xl bg-white border border-violet-200 p-3">
          <p className="text-xs font-semibold text-violet-700">RASCUNHO — resposta padrão “{draft.label}” (nada salvo ainda)</p>
          <textarea
            value={draft.text}
            onChange={(e) => setDraftState((prev) => ({ ...prev, [index]: { ...draft, text: e.target.value } }))}
            className="w-full min-h-[96px] rounded-lg border border-gray-200 px-2 py-2 text-sm"
          />
          <button
            onClick={() => approveDraft(index)}
            disabled={draftBusy[index] || !draft.text.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-700 text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {draftBusy[index] ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Salvar resposta
          </button>
        </div>
      )
    }
    return (
      <div className="mt-3 space-y-2 rounded-xl bg-white border border-violet-200 p-3">
        <p className="text-xs font-semibold text-violet-700">RASCUNHO — brief da Modo (nada publicado)</p>
        <textarea
          value={draft.brief}
          onChange={(e) => setDraftState((prev) => ({ ...prev, [index]: { ...draft, brief: e.target.value } }))}
          className="w-full min-h-[120px] rounded-lg border border-gray-200 px-2 py-2 text-sm"
        />
        <button
          onClick={() => approveDraft(index)}
          disabled={draftBusy[index]}
          className="inline-flex items-center gap-2 rounded-xl bg-violet-700 text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
        >
          <Copy className="w-4 h-4" /> Criar rascunho na Modo
        </button>
      </div>
    )
  }

  const showBriefing = briefing && !compact && !briefingHidden && (briefingLoading || briefingItems.length > 0)

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6">
      <div className="flex items-center gap-2 mb-1">
        <Bot className="w-5 h-5 text-violet-700" />
        <h2 className="font-bold text-gray-900">Maya — agente do consultório</h2>
        <span className="rounded-full bg-violet-100 text-violet-700 px-2 py-0.5 text-xs font-semibold">Fase 1</span>
      </div>
      <p className="text-sm text-gray-600">
        Converse sobre a operação do consultório: agenda do dia, pendências do
        CRM, handoffs do WhatsApp, créditos da Modo e respostas padrão. A Maya
        não diagnostica, não receita e não vê dados clínicos. Nas configurações
        abaixo: delegação Nível 2, memória com opt-in e o registro de tudo que
        ela fez.
      </p>

      {showBriefing ? (
        <div className="mt-4 rounded-2xl bg-violet-50 border border-violet-100 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-violet-950">
              <Sparkles className="w-4 h-4" /> Briefing do dia
            </p>
            <button onClick={() => setBriefingHidden(true)} className="text-xs font-semibold text-violet-700 hover:underline">
              Ocultar
            </button>
          </div>
          {briefingLoading ? (
            <p className="text-sm text-violet-800 mt-2 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Montando seu dia…</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {briefingItems.map((item) => (
                <li key={item.id}>
                  <Link href={item.href} className="block rounded-xl bg-white border border-violet-200 px-3 py-2 hover:border-violet-400">
                    <p className="text-sm font-semibold text-violet-950">{item.title}</p>
                    <p className="text-xs text-violet-800 mt-0.5">{item.detail}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        {messages.length === 0 ? (
          <div className="flex flex-wrap gap-2">
            {['O que tenho hoje?', 'Me resume o dia', 'O que está pendente?', 'Sugere uma peça da Modo'].map((suggestion) => (
              <button
                key={suggestion}
                onClick={() => setInput(suggestion)}
                className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100"
              >
                {suggestion}
              </button>
            ))}
          </div>
        ) : null}

        <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
          {messages.map((msg, i) => (
            <div key={i} className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              <div
                className={
                  msg.role === 'user'
                    ? 'max-w-[85%] rounded-2xl bg-violet-700 text-white px-3 py-2.5 text-sm whitespace-pre-wrap'
                    : 'max-w-[90%] rounded-2xl bg-violet-50 border border-violet-100 px-3 py-2.5 text-sm text-violet-950 whitespace-pre-wrap'
                }
              >
                <p>{msg.text}</p>
                {msg.role === 'maya' && msg.draft ? renderDraft(msg, i) : null}
                {msg.options?.length ? (
                  <div className="space-y-2 mt-3">
                    {msg.options.map((option, j) => (
                      <div key={j} className="rounded-xl bg-white border border-violet-200 px-3 py-2.5">
                        <p className="text-sm font-semibold text-violet-950">{String(option?.provider || 'Horário disponível')}</p>
                        <p className="text-xs text-violet-800 mt-0.5">
                          {[option?.date, option?.time, option?.location].filter(Boolean).join(' • ')}
                        </p>
                        {option?.bookingUrl ? (
                          <a href={String(option.bookingUrl)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-1.5 text-xs font-semibold text-violet-700 hover:underline">
                            <CalendarDays className="w-3.5 h-3.5" /> Agendar
                          </a>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                {msg.links?.length ? (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {msg.links.map((link) => (
                      <Link key={link.href} href={link.href} className="text-xs font-semibold text-violet-700 hover:underline">
                        {link.label} →
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
          {loading ? (
            <p className="text-sm text-violet-800 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Maya pensando…</p>
          ) : null}
          <div ref={bottomRef} />
        </div>

        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              ask()
            }
          }}
          maxLength={12000}
          placeholder="Ex.: O que tenho hoje? Cria um follow-up para a Ana. Sugere uma peça da Modo."
          className="w-full min-h-[72px] rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-violet-500/20"
        />
        <label className="flex items-start gap-2 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 accent-violet-700"
          />
          <span>
            Autorizo a Maya a pesquisar disponibilidade na web usando apenas este
            pedido operacional. Nenhum dado clínico do paciente é enviado.
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={ask}
            disabled={loading || !input.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-700 text-white px-4 py-3 text-sm font-semibold disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Perguntar à Maya
          </button>
          {messages.some((m) => m.role === 'maya' && m.needsConsent) ? (
            <button
              onClick={confirmSearch}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-700 text-violet-700 px-4 py-3 text-sm font-semibold disabled:opacity-60"
            >
              <Check className="w-4 h-4" /> Confirmar e pesquisar
            </button>
          ) : null}
        </div>

        {error ? (
          <p className="rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-3 py-2">{error}</p>
        ) : null}

        {notice ? (
          <p role="status" className="rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm px-3 py-2">{notice}</p>
        ) : null}

        {!compact ? (
          <div className="flex flex-wrap gap-4 text-sm">
            <Link href="/agenda" className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline">
              <CalendarDays className="w-4 h-4" /> Abrir agenda (Cal.com é a fonte oficial)
            </Link>
            <Link href="/crm" className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline">
              <ClipboardList className="w-4 h-4" /> Abrir CRM
            </Link>
            <Link href="/modo" className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline">
              <Megaphone className="w-4 h-4" /> Abrir Modo
            </Link>
            <Link href="/whatsapp" className="inline-flex items-center gap-1 font-semibold text-violet-700 hover:underline">
              <MessageCircle className="w-4 h-4" /> Abrir WhatsApp
            </Link>
          </div>
        ) : null}
        <p className="text-xs text-gray-400 flex items-center gap-1">
          <ChevronDown className="w-3 h-3" /> A Maya prepara rascunhos — nada é enviado ou salvo sem a sua aprovação.
        </p>

        {!compact ? (
          <div className="mt-4 rounded-2xl border border-gray-200">
            <button onClick={toggleSettings} className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-900">
              Configurações da Maya — delegação, memória e registro
              <ChevronDown className={`w-4 h-4 transition-transform ${settingsOpen ? 'rotate-180' : ''}`} />
            </button>
            {settingsOpen ? (
              <div className="px-4 pb-4 space-y-4 text-sm">
                <div>
                  <p className="font-semibold text-gray-900">
                    Nível de autoridade: {delegationLoaded ? (delegation.level === 2 ? 'Nível 2 — executa dentro da casa' : 'Nível 1 — só prepara rascunhos') : 'carregando…'}
                  </p>
                  <p className="text-xs text-gray-600 mt-1">
                    No Nível 2 a Maya executa sozinha só ações internas e reversíveis (organizar a fila, criar rascunhos de follow-up até {delegation.dailyFollowupCap}/dia, lista de encaixes, rascunho de retorno) — e tudo fica registrado abaixo. Nada externo sai sem a sua aprovação: WhatsApp, e-mail, publicação, agendamento, assinatura e cobrança continuam exigindo o seu toque.
                  </p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {delegation.level === 1 ? (
                      <button
                        onClick={() => saveDelegation({ ...delegation, level: 2 })}
                        disabled={settingsBusy}
                        className="rounded-xl bg-violet-700 text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                      >
                        Ativar Nível 2
                      </button>
                    ) : (
                      <button
                        onClick={() => saveDelegation({ ...delegation, level: 1 })}
                        disabled={settingsBusy}
                        className="rounded-xl border border-red-300 text-red-700 px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                      >
                        Revogar — voltar ao Nível 1
                      </button>
                    )}
                  </div>
                </div>

                {delegation.level === 2 ? (
                  <div>
                    <p className="font-semibold text-gray-900">Ações delegadas (Nível 2)</p>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {(['organize_crm_queue', 'create_followup_drafts', 'prepare_fitting_list', 'draft_return_message'] as const).map((task) => (
                        <button
                          key={task}
                          onClick={() => runDelegated(task)}
                          disabled={loading || settingsBusy}
                          className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-60"
                        >
                          {MAYA_LEVEL2_ACTION_LABELS[task]}
                        </button>
                      ))}
                      <button
                        onClick={() => runDelegated('weekly_review')}
                        disabled={loading || settingsBusy}
                        className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-60"
                      >
                        Revisão da semana
                      </button>
                    </div>
                  </div>
                ) : null}

                <div>
                  <p className="font-semibold text-gray-900">Memória da Maya</p>
                  <label className="flex items-start gap-2 text-xs text-gray-600 mt-1">
                    <input
                      type="checkbox"
                      checked={delegation.memoryOptIn}
                      onChange={(e) => saveDelegation({ ...delegation, memoryOptIn: e.target.checked })}
                      disabled={settingsBusy}
                      className="mt-0.5 accent-violet-700"
                    />
                    <span>Lembrar o tom da clínica e minhas preferências entre conversas (opt-in). Sem isso, cada conversa começa do zero. Nunca grava conteúdo clínico nem dado de paciente.</span>
                  </label>
                  {delegation.memoryOptIn ? (
                    <div className="space-y-2 mt-2">
                      {(['clinic_tone', 'preferences'] as const).map((key) => (
                        <div key={key}>
                          <label className="text-xs font-semibold text-gray-700">{MAYA_MEMORY_KEY_LABELS[key]}</label>
                          <div className="flex gap-2 mt-1">
                            <input
                              value={memoryInputs[key] || ''}
                              onChange={(e) => setMemoryInputs((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="flex-1 rounded-lg border border-gray-200 px-2 py-2 text-sm"
                              placeholder={key === 'clinic_tone' ? 'Ex.: tom acolhedor, linguagem simples' : 'Ex.: prefiro follow-up em 2 dias'}
                            />
                            <button
                              onClick={() => saveMemory(key)}
                              disabled={settingsBusy || !(memoryInputs[key] || '').trim()}
                              className="rounded-xl bg-violet-700 text-white px-3 py-2 text-sm font-semibold disabled:opacity-60"
                            >
                              Salvar
                            </button>
                          </div>
                        </div>
                      ))}
                      <button
                        onClick={clearMemory}
                        disabled={settingsBusy}
                        className="text-xs font-semibold text-red-700 hover:underline disabled:opacity-60"
                      >
                        Apagar toda a memória
                      </button>
                    </div>
                  ) : null}
                </div>

                <div>
                  <p className="font-semibold text-gray-900">Registro de ações da Maya</p>
                  {actionsLog.length === 0 ? (
                    <p className="text-xs text-gray-600 mt-1">Nenhuma ação registrada ainda.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 max-h-[180px] overflow-y-auto">
                      {actionsLog.map((a) => (
                        <li key={a.id} className="text-xs text-gray-700">
                          <span className="font-semibold">{a.action}</span>
                          {' — '}
                          {new Date(a.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          {` (Nível ${a.delegationLevel})`}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
