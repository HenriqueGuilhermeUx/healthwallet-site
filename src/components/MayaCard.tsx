'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { answerLocally, type MayaDraft } from '@/lib/maya-local'
import type { BriefingItem, StaffContext } from '@/lib/staff-context'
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
// - Chat: POST /api/staff/assistant. A função mydatamed-assistant ainda não
//   existe no smart-bot-staff — sem env configurada a rota responde 503
//   assistant_not_configured e o card responde em modo local (contexto da
//   /api/staff/context + base de conhecimento curada, sem dado novo).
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
  context_unavailable: 'Não consegui ler o contexto do consultório agora.',
  title_required: 'Informe o título da tarefa.',
  task_create_failed: 'Não consegui criar a tarefa — tente de novo.',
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
  const [briefingItems, setBriefingItems] = useState<BriefingItem[]>([])
  const [briefingLoading, setBriefingLoading] = useState(!compact && briefing)
  const [briefingHidden, setBriefingHidden] = useState(false)
  const [context, setContext] = useState<StaffContext | null>(null)
  const [draftState, setDraftState] = useState<Record<number, MayaDraft>>({})
  const [draftBusy, setDraftBusy] = useState<Record<number, boolean>>({})
  const [draftDone, setDraftDone] = useState<Record<number, string>>({})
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

      // Chat: assistente do Staff; sem ela, modo local.
      const { res, payload } = await authedFetch('/api/staff/assistant', {
        method: 'POST',
        body: JSON.stringify({ message, context }),
      })
      if (res.ok) {
        setMessages((prev) => [...prev, { role: 'maya', text: String(payload?.response || '') }])
        return
      }
      if (payload?.error !== 'assistant_not_configured' && payload?.error !== 'assistant_unavailable') {
        setError(ERROR_LABELS[String(payload?.error)] || 'Não foi possível consultar a Maya.')
        return
      }
      const ctx = await loadContext()
      if (!ctx) {
        setError(ERROR_LABELS.context_unavailable)
        return
      }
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
        await navigator.clipboard.writeText(draft.brief).catch(() => {})
        setDraftDone((prev) => ({ ...prev, [index]: 'Brief copiado — cole no /modo. O cliente Modo no portal ainda não existe, por isso nada foi enviado.' }))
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
        <p className="text-xs font-semibold text-violet-700">RASCUNHO — brief da Modo (só texto; nada enviado)</p>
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
          <Copy className="w-4 h-4" /> Copiar brief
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
        não diagnostica, não receita e não vê dados clínicos.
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
      </div>
    </div>
  )
}
