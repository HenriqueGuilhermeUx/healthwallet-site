'use client'

import { useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { Bot, CalendarDays, Check, Loader2, Send } from 'lucide-react'

// Maya — agente do consultório (Fase 1 do ecossistema).
// Uso inicial: buscar disponibilidade na agenda e preparar handoffs para a
// recepção. A agenda oficial é o Cal.com — a Maya consulta, não substitui.
// Só envia a mensagem digitada pelo profissional; nenhum dado clínico vai
// para o Staff (ver /api/staff/*). Por enquanto a única capability é
// 'web.appointment.search'.
//
// Fluxo de consentimento (contrato real do gateway staff-capabilities,
// smart-bot-staff v2.4.0): sem consentimento o gateway responde
// needs_confirmation / external_web_search_consent; a UI mostra o texto do
// gateway e o botão "Confirmar e pesquisar", que rechama com consent: true.

const ERROR_LABELS: Record<string, string> = {
  unauthorized: 'Sessão expirada — entre novamente.',
  unsupported_scope: 'Essa ação ainda não é suportada pela Maya.',
  message_required: 'Digite o que você quer buscar na agenda.',
  not_configured: 'Maya ainda não configurada — fale com o suporte.',
  staff_capability_unavailable: 'Maya indisponível no momento — tente de novo.',
}

type StaffOption = {
  provider?: string
  date?: string
  time?: string
  location?: string
  bookingUrl?: string
  [key: string]: unknown
}

export default function MayaCard({ compact = false }: { compact?: boolean }) {
  const [message, setMessage] = useState('')
  const [consent, setConsent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [answer, setAnswer] = useState('')
  const [options, setOptions] = useState<StaffOption[]>([])
  const [needsConsent, setNeedsConsent] = useState(false)
  const [error, setError] = useState('')

  async function ask(withConsent: boolean) {
    if (loading) return
    setError('')
    setAnswer('')
    setOptions([])
    setNeedsConsent(false)
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) {
      setError(ERROR_LABELS.unauthorized)
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/staff/capabilities', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          capability: 'web.appointment.search',
          message,
          consent: withConsent,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(ERROR_LABELS[String(payload?.error)] || 'Não foi possível consultar a Maya.')
        return
      }
      if (payload?.handled === false) {
        setError('A Maya só busca disponibilidade de consultas — reformule o pedido como uma busca de horário.')
        return
      }
      if (payload?.status === 'needs_confirmation' && payload?.confirmationKind === 'external_web_search_consent') {
        setAnswer(String(payload?.response || ''))
        setNeedsConsent(true)
        return
      }
      setAnswer(String(payload?.response || ''))
      setOptions(Array.isArray(payload?.options) ? payload.options.slice(0, 5) : [])
    } catch {
      setError(ERROR_LABELS.staff_capability_unavailable)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6">
      <div className="flex items-center gap-2 mb-1">
        <Bot className="w-5 h-5 text-violet-700" />
        <h2 className="font-bold text-gray-900">Maya — agente do consultório</h2>
        <span className="rounded-full bg-violet-100 text-violet-700 px-2 py-0.5 text-xs font-semibold">Fase 1</span>
      </div>
      <p className="text-sm text-gray-600">
        Pergunte sobre disponibilidade na agenda (a fonte oficial é o Cal.com) e
        prepare o handoff para a recepção. A Maya não diagnostica, não receita
        e não vê dados clínicos — só a mensagem que você digitar aqui.
      </p>

      <div className="mt-4 space-y-3">
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={12000}
          placeholder="Ex.: Quais horários livres na próxima terça de manhã?"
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
        <button
          onClick={() => ask(consent)}
          disabled={loading || !message.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-700 text-white px-4 py-3 text-sm font-semibold disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Perguntar à Maya
        </button>

        {error ? (
          <p className="rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-3 py-2">{error}</p>
        ) : null}

        {answer ? (
          <div className="rounded-xl bg-violet-50 border border-violet-100 px-3 py-3">
            <p className="text-sm text-violet-950 whitespace-pre-wrap">{answer}</p>
            {needsConsent ? (
              <button
                onClick={() => {
                  setConsent(true)
                  ask(true)
                }}
                disabled={loading}
                className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl bg-violet-700 text-white px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                Confirmar e pesquisar
              </button>
            ) : null}
            {options.length ? (
              <div className="space-y-2 mt-3">
                {options.map((option, i) => (
                  <div key={i} className="rounded-xl bg-white border border-violet-200 px-3 py-2.5">
                    <p className="text-sm font-semibold text-violet-950">
                      {String(option?.provider || 'Horário disponível')}
                    </p>
                    <p className="text-xs text-violet-800 mt-0.5">
                      {[option?.date, option?.time, option?.location].filter(Boolean).join(' • ')}
                    </p>
                    {option?.bookingUrl ? (
                      <a
                        href={String(option.bookingUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 mt-1.5 text-xs font-semibold text-violet-700 hover:underline"
                      >
                        <CalendarDays className="w-3.5 h-3.5" /> Agendar
                      </a>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {!compact ? (
          <Link href="/agenda" className="inline-flex items-center gap-1 text-sm font-semibold text-violet-700 hover:underline">
            <CalendarDays className="w-4 h-4" /> Abrir agenda (Cal.com é a fonte oficial)
          </Link>
        ) : null}
      </div>
    </div>
  )
}
