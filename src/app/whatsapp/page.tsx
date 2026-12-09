'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Bot,
  CalendarDays,
  CheckCircle,
  Clock,
  Loader2,
  MessageCircle,
  Phone,
  ShieldAlert,
} from 'lucide-react'
import {
  RED_FLAG_SCRIPT,
  SMARTBOTS_ACTIVATION_STEPS,
  SMARTBOTS_DISCLAIMER,
  SMARTBOTS_STANDARD_ANSWERS,
  type SmartbotsStandardAnswers,
} from '@/lib/smartbots'

// Ativação do módulo SmartBots em poucos cliques (draft).
// Linguagem simples, sem jargão. Nada aqui conecta número nenhum sozinho:
// conectar o WhatsApp abre o cadastro oficial (Kapso) dentro do SmartBots,
// e sem número livre o profissional entra na fila de espera.
// O bot nunca diagnostica, prescreve ou faz triagem — ver o quadro vermelho.

type Handoff = { id: string; created_at: string; payload: any }

export default function WhatsappPage() {
  const { user, professional, session, loading: authLoading } = useAuth()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [info, setInfo] = useState<any>(null)
  const [handoffs, setHandoffs] = useState<Handoff[]>([])
  const [answers, setAnswers] = useState<SmartbotsStandardAnswers>({ ...SMARTBOTS_STANDARD_ANSWERS })
  const [handoffName, setHandoffName] = useState('')
  const [handoffContact, setHandoffContact] = useState('')
  const [handoffHours, setHandoffHours] = useState('seg–sex, 9h às 18h')

  useEffect(() => {
    if (!authLoading && !user) router.push('/login')
  }, [authLoading, user, router])

  useEffect(() => {
    if (user && professional && session?.access_token) {
      load()
      loadHandoffs()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, professional, session?.access_token])

  async function load() {
    setLoading(true)
    try {
      const res = await fetch('/api/smartbots/activate', {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao carregar o módulo')
      setInfo(json)
      if (json.module?.standard_answers) setAnswers({ ...SMARTBOTS_STANDARD_ANSWERS, ...json.module.standard_answers })
      if (json.module?.handoff) {
        setHandoffName(json.module.handoff.contact_name || '')
        setHandoffContact(json.module.handoff.contact_channel || '')
        setHandoffHours(json.module.handoff.hours || 'seg–sex, 9h às 18h')
      }
    } catch (error: any) {
      toast.error(error.message || 'Erro ao carregar o módulo')
    } finally {
      setLoading(false)
    }
  }

  async function loadHandoffs() {
    try {
      const res = await fetch('/api/smartbots/events?status=pending', {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      })
      const json = await res.json()
      if (res.ok) setHandoffs(json.events || [])
    } catch {
      // Painel de handoffs é opcional: a ativação segue sem ele.
    }
  }

  async function save(patch: Record<string, any>, successMessage: string) {
    if (!session?.access_token) return toast.error('Sessão inválida')
    setSaving(true)
    try {
      const res = await fetch('/api/smartbots/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(patch),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao salvar')
      setInfo((prev: any) => ({ ...prev, module: json.module }))
      toast.success(successMessage)
      if (json.next_steps?.length) toast.info(json.next_steps[0])
    } catch (error: any) {
      toast.error(error.message || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  if (authLoading || !professional || loading) {
    return <div className="min-h-[60vh] flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-emerald-600" /></div>
  }

  const eligibility = info?.eligibility || 'unavailable'
  const moduleStatus = info?.module?.status || 'draft'
  const quota = info?.quota

  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <Link href="/consultorio" className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline">
        <ArrowLeft className="w-4 h-4" /> Voltar ao consultório
      </Link>

      <section className="rounded-3xl bg-gradient-to-br from-emerald-900 via-slate-950 to-violet-950 text-white p-6 md:p-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold mb-4">
          <MessageCircle className="w-4 h-4" /> Atendimento por WhatsApp
        </div>
        <h1 className="text-3xl md:text-4xl font-bold">O bot atende no WhatsApp. Você continua no comando.</h1>
        <p className="text-white/75 mt-3 max-w-2xl">
          Ele agenda, confirma, remarca e responde dúvidas simples — dia e noite. Quando o paciente pede uma pessoa,
          ele passa para a recepção. Ele nunca dá diagnóstico, nunca receita e nunca avalia sintoma.
        </p>
        <div className="mt-5 flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-white/10 px-3 py-1">Plano: {info?.plan_code || '—'}</span>
          <span className="rounded-full bg-white/10 px-3 py-1">
            {eligibility === 'included' ? `Incluído no plano (${quota?.responsesPerMonth || 0} respostas/mês)` : eligibility === 'addon' ? 'Disponível como add-on (R$ 99/mês)' : 'Não disponível neste plano'}
          </span>
          <span className="rounded-full bg-white/10 px-3 py-1">
            {info?.flag_enabled ? 'Módulo liberado' : 'Módulo aguardando liberação'}
          </span>
          <span className="rounded-full bg-white/10 px-3 py-1">Status: {moduleStatus}</span>
        </div>
      </section>

      {eligibility === 'unavailable' && (
        <div className="rounded-3xl bg-amber-50 border border-amber-200 p-5 text-sm text-amber-900">
          O atendimento por WhatsApp não está no seu plano atual. Suba para o Pro para incluir o bot, ou fale com a equipe para contratar como add-on.
        </div>
      )}

      {eligibility !== 'unavailable' && (
        <>
          <section className="rounded-3xl bg-white border border-gray-100 shadow-sm p-6 space-y-4">
            <StepHeader n={1} title={SMARTBOTS_ACTIVATION_STEPS[0].title} description={SMARTBOTS_ACTIVATION_STEPS[0].description} />
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => save({ whatsapp_status: 'connect_requested' }, 'Pedido de conexão registrado. O cadastro do número abre dentro do SmartBots.')}
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 text-white px-5 py-3 font-semibold disabled:opacity-60"
              >
                <Phone className="w-4 h-4" /> Conectar meu número
              </button>
              <button
                onClick={() => save({ whatsapp_status: 'waitlist' }, 'Você entrou na fila de espera do número.')}
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-5 py-3 font-semibold disabled:opacity-60"
              >
                <Clock className="w-4 h-4" /> Entrar na fila de espera
              </button>
            </div>
            <p className="text-sm text-gray-500">
              Nenhum número é contratado agora. Se não houver número livre, você fica na fila e avisamos quando liberar.
            </p>
          </section>

          <section className="rounded-3xl bg-white border border-gray-100 shadow-sm p-6 space-y-4">
            <StepHeader n={2} title={SMARTBOTS_ACTIVATION_STEPS[1].title} description={SMARTBOTS_ACTIVATION_STEPS[1].description} />
            <button
              onClick={() => save({ agenda_source: 'calcom' }, info?.has_calendar ? 'Agenda do MyDataMed conectada.' : 'Agenda marcada para conectar — confirme a integração com o Cal.com em Agenda.')}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-700 text-white px-5 py-3 font-semibold disabled:opacity-60"
            >
              <CalendarDays className="w-4 h-4" /> Usar minha agenda do MyDataMed
            </button>
            <p className="text-sm text-gray-500">
              {info?.has_calendar ? 'Sua agenda já está ligada ao portal.' : 'Ainda não encontramos uma agenda ligada. Conecte o Cal.com em Agenda e volte aqui.'}
              {' '}O bot usa Consulta (60 min) e Retorno (30 min), seg–sex 9h–18h e sáb 9h–13h.
            </p>
          </section>

          <section className="rounded-3xl bg-white border border-gray-100 shadow-sm p-6 space-y-4">
            <StepHeader n={3} title={SMARTBOTS_ACTIVATION_STEPS[2].title} description={SMARTBOTS_ACTIVATION_STEPS[2].description} />
            <div className="space-y-3">
              {(Object.keys(SMARTBOTS_STANDARD_ANSWERS) as (keyof SmartbotsStandardAnswers)[]).map((key) => (
                <label key={key} className="block">
                  <span className="text-sm font-semibold text-gray-900 capitalize">{key}</span>
                  <textarea
                    value={answers[key]}
                    onChange={(e) => setAnswers({ ...answers, [key]: e.target.value })}
                    className="mt-1 w-full min-h-[64px] rounded-2xl border border-gray-200 p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </label>
              ))}
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="text-sm font-semibold text-gray-900">Quem recebe na recepção</span>
                <input value={handoffName} onChange={(e) => setHandoffName(e.target.value)} placeholder="Nome da pessoa" className="mt-1 w-full rounded-2xl border border-gray-200 p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20" />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-900">WhatsApp da recepção</span>
                <input value={handoffContact} onChange={(e) => setHandoffContact(e.target.value)} placeholder="(11) 99999-9999" className="mt-1 w-full rounded-2xl border border-gray-200 p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20" />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-gray-900">Horário da recepção</span>
                <input value={handoffHours} onChange={(e) => setHandoffHours(e.target.value)} className="mt-1 w-full rounded-2xl border border-gray-200 p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20" />
              </label>
            </div>
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4">
              <p className="font-semibold text-red-900 flex items-center gap-2"><ShieldAlert className="w-5 h-5" /> Se o paciente relatar algo grave</p>
              <p className="text-sm text-red-800 mt-2">{RED_FLAG_SCRIPT}</p>
              <p className="text-xs text-red-700 mt-2">O bot não avalia sintoma nenhum. Ele só repassa para a recepção e orienta procurar ajuda imediata.</p>
            </div>
            <button
              onClick={() => save(
                { activate: true, standard_answers: answers, handoff: { contact_name: handoffName, contact_channel: handoffContact, hours: handoffHours } },
                'Bot registrado para ligar. Falta só confirmar a conexão do número.',
              )}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 text-white px-5 py-3 font-semibold disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bot className="w-4 h-4" />} Ligar o bot
            </button>
          </section>

          <section className="rounded-3xl bg-white border border-gray-100 shadow-sm p-6">
            <h2 className="font-bold text-gray-900 flex items-center gap-2"><Phone className="w-5 h-5 text-emerald-700" /> Pedidos de atendimento humano</h2>
            {handoffs.length ? (
              <div className="space-y-3 mt-4">
                {handoffs.map((item) => (
                  <div key={item.id} className="rounded-2xl bg-gray-50 border border-gray-100 p-3 text-sm">
                    <p className="font-semibold text-gray-900">{item.payload?.patient_name || item.payload?.visitor_name || 'Paciente'} — quer falar com a recepção</p>
                    <p className="text-gray-600 mt-1">{item.payload?.handoff_reason || item.payload?.reason || 'Pedido feito no WhatsApp.'}</p>
                    <p className="text-xs text-gray-500 mt-1">{new Date(item.created_at).toLocaleString('pt-BR')}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500 mt-3">Nenhum pedido pendente. Quando um paciente pedir para falar com uma pessoa, aparece aqui.</p>
            )}
          </section>
        </>
      )}

      <p className="text-xs text-gray-500 flex items-start gap-2">
        <CheckCircle className="w-4 h-4 shrink-0 text-emerald-700" /> {SMARTBOTS_DISCLAIMER}
      </p>
    </main>
  )
}

function StepHeader({ n, title, description }: { n: number; title: string; description: string }) {
  return (
    <div>
      <p className="text-xs font-bold text-emerald-700">Passo {n} de 3</p>
      <h2 className="font-bold text-gray-900 text-lg">{title}</h2>
      <p className="text-sm text-gray-600 mt-1">{description}</p>
    </div>
  )
}
