'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  Megaphone,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react'

/**
 * Módulos do consultório — SmartBots (WhatsApp) e Motor Modo (marketing).
 *
 * FRENTE 3 (draft, 09/12/2026) — UX de ativação em poucos cliques, sem jargão.
 *
 * O que esta versão FAZ de verdade:
 * - Lê o plano do profissional (professional_commercial_subscriptions) e a
 *   flag crm_smartbots (professional_feature_access, quando existir) e mostra
 *   o estado real de cada módulo: Ativo / Incluído no plano / Add-on.
 * - Guia em 3 passos simples o que vem depois de ativar, com o próximo passo
 *   sempre óbvio. Nenhum passo promete o que não existe.
 *
 * O que esta versão NÃO faz (ver MODULES_ACTIVATION_SPEC.md):
 * - Não conecta WhatsApp nem mexe no Kapso (Embedded Signup só na etapa de
 *   implementação, com fila de espera quando não houver número livre).
 * - Não cobra nada nem altera o plano (preços 97/197/397 vs. código
 *   129/199/399 ainda precisam ser reconciliados — decisão do Henrique).
 * - Não publica nada: a Modo só publica com aprovação do profissional, e a
 *   publicação direta no Instagram de terceiros depende do Meta App Review.
 * - Não grava pedido de ativação: o botão "Ver passos para ativar" abre o
 *   guia; o clique de ativação real (flag + provisionamento) vem na próxima
 *   etapa, com a API descrita no spec.
 */

type ModuleStatus = 'active' | 'included' | 'addon' | 'soon'

type ModuleState = {
  smartbots: ModuleStatus
  modo: ModuleStatus
  planCode: string | null
  modoRemaining: number | null
}

const initialState: ModuleState = { smartbots: 'soon', modo: 'soon', planCode: null, modoRemaining: null }

const STATUS_LABEL: Record<ModuleStatus, { label: string; className: string }> = {
  active: { label: 'Ativo', className: 'bg-emerald-100 text-emerald-800' },
  included: { label: 'Incluído no seu plano', className: 'bg-sky-100 text-sky-800' },
  addon: { label: 'Add-on — fale com a equipe', className: 'bg-amber-100 text-amber-800' },
  soon: { label: 'Em breve', className: 'bg-gray-100 text-gray-600' },
}

export default function ModulesSection() {
  const { user, professional } = useAuth()
  const [state, setState] = useState<ModuleState>(initialState)
  const [openModule, setOpenModule] = useState<'smartbots' | 'modo' | null>(null)

  useEffect(() => {
    if (user && professional) loadState()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, professional])

  async function loadState() {
    if (!user) return
    try {
      const { data: sub } = await supabase
        .from('professional_commercial_subscriptions')
        .select('plan_code, included_modo_credits, used_modo_credits')
        .eq('professional_user_id', user.id)
        .maybeSingle()

      const planCode = (sub?.plan_code as string | null) || null
      const included = Number(sub?.included_modo_credits || 0)
      const used = Number(sub?.used_modo_credits || 0)

      // Flag crm_smartbots já prevista no SQL comercial (professional_feature_access).
      // Leitura defensiva: se a tabela/coluna não existir, cai para 'soon'.
      let smartbotsActive = false
      try {
        const { data: flags } = await supabase
          .from('professional_feature_access')
          .select('*')
          .eq('professional_user_id', user.id)
        const rows = (flags || []) as any[]
        smartbotsActive = rows.some((row) => {
          const key = String(row.feature_key || row.key || row.feature || '')
          const on = row.is_enabled ?? row.enabled ?? row.has_access ?? false
          return key === 'crm_smartbots' && on === true
        })
      } catch {
        smartbotsActive = false
      }

      // Regra do blueprint (§2.4 / §5.4): Pro e Clínica incluem os dois módulos;
      // Essencial contrata como add-on. Preços em revisão — nenhum valor é
      // exibido aqui até a reconciliação (§0) ser decidida.
      const includedPlan = planCode === 'pro' || planCode === 'clinic'
      setState({
        smartbots: smartbotsActive ? 'active' : includedPlan ? 'included' : planCode === 'start' ? 'addon' : 'soon',
        modo: included > 0 ? 'included' : planCode === 'start' ? 'addon' : 'soon',
        planCode,
        modoRemaining: included > 0 ? Math.max(0, included - used) : null,
      })
    } catch {
      // Painel segue utilizável; os módulos aparecem como "Em breve".
    }
  }

  return (
    <section className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            <h2 className="font-bold text-gray-900 text-lg">Novos módulos do seu consultório</h2>
          </div>
          <p className="text-sm text-gray-600 mt-2 max-w-2xl">
            Ative em poucos cliques. Nada é publicado, agendado ou cobrado sem a sua confirmação.
          </p>
        </div>
        <Link href="/planos" className="text-sm font-semibold text-emerald-700 hover:underline">
          Ver o que o meu plano inclui
        </Link>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mt-5">
        <ModuleCard
          icon={MessageCircle}
          title="WhatsApp da clínica que responde por você"
          tag="SmartBots"
          description="Agenda, confirma e faz o pré-atendimento no WhatsApp da clínica, usando a sua agenda. Você revisa tudo antes de ligar."
          status={state.smartbots}
          open={openModule === 'smartbots'}
          onToggle={() => setOpenModule(openModule === 'smartbots' ? null : 'smartbots')}
          steps={[
            { title: 'Conectar o número da clínica', text: 'Você conecta o WhatsApp da clínica em poucas telas. Se não houver número livre, você entra na fila de espera — sem custo agora.' },
            { title: 'Usar a sua agenda do MyDataMed', text: 'O bot passa a agendar com a sua agenda. Se a agenda não confirmar, o bot também não confirma.' },
            { title: 'Revisar as respostas e testar', text: 'Você revisa 5 respostas-padrão e testa no seu próprio WhatsApp antes de ligar para os pacientes.' },
          ]}
          guardrail="O bot não dá diagnóstico, não receita e não substitui a sua equipe. Em urgência, ele orienta a procurar ajuda imediata (192)."
          ctaHref="/modo"
          ctaLabel="Depois: ver o motor de marketing"
        />
        <ModuleCard
          icon={Megaphone}
          title="Marketing do consultório, com a sua aprovação"
          tag="Motor Modo — powered by Modo"
          description="A Modo cria a semana de posts, stories e roteiros do consultório. Nada é publicado sem você aprovar."
          status={state.modo}
          open={openModule === 'modo'}
          onToggle={() => setOpenModule(openModule === 'modo' ? null : 'modo')}
          steps={[
            { title: 'Completar o perfil público', text: 'Nome, especialidade, serviços e cidade — é daí que a Modo entende o seu consultório.' },
            { title: 'Ver a semana pronta', text: 'Posts educativos, stories e roteiros de Reel, criados a partir da sua especialidade.' },
            { title: 'Aprovar e publicar', text: 'Você aprova peça por peça. A publicação direta no Instagram depende da liberação da Meta — até lá, você baixa a peça e posta.' },
          ]}
          guardrail="Conteúdo de saúde segue as regras do seu conselho: sem promessa de cura ou de resultado."
          ctaHref="/modo"
          ctaLabel="Abrir o motor Modo"
          extra={state.modoRemaining !== null ? `${state.modoRemaining} créditos Modo restantes neste ciclo.` : null}
        />
      </div>
    </section>
  )
}

function ModuleCard({
  icon: Icon,
  title,
  tag,
  description,
  status,
  open,
  onToggle,
  steps,
  guardrail,
  ctaHref,
  ctaLabel,
  extra,
}: {
  icon: any
  title: string
  tag: string
  description: string
  status: ModuleStatus
  open: boolean
  onToggle: () => void
  steps: { title: string; text: string }[]
  guardrail: string
  ctaHref: string
  ctaLabel: string
  extra?: string | null
}) {
  const pill = STATUS_LABEL[status]
  return (
    <div className="rounded-3xl border border-gray-100 bg-gray-50 p-5">
      <div className="flex items-start justify-between gap-3">
        <Icon className="w-8 h-8 text-emerald-700 shrink-0" />
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${pill.className}`}>{pill.label}</span>
      </div>
      <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 mt-4">{tag}</p>
      <h3 className="font-bold text-gray-900 text-lg leading-snug mt-1">{title}</h3>
      <p className="text-sm text-gray-600 mt-2">{description}</p>
      {extra ? <p className="text-sm font-semibold text-gray-900 mt-2">{extra}</p> : null}

      <button
        onClick={onToggle}
        aria-expanded={open}
        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-950 text-white px-4 py-2.5 text-sm font-semibold hover:bg-slate-800"
      >
        {status === 'active' ? 'Ver passos e acompanhar' : 'Ver passos para ativar'}
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <ol className="mt-4 space-y-3">
          {steps.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="shrink-0 w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center mt-0.5">
                {i + 1}
              </span>
              <div>
                <p className="font-semibold text-gray-900 text-sm">{step.title}</p>
                <p className="text-sm text-gray-600 mt-0.5">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : null}

      <p className="flex gap-2 text-xs text-gray-500 mt-4">
        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
        {guardrail}
      </p>
      <Link href={ctaHref} className="inline-flex items-center gap-1 mt-3 text-sm font-semibold text-emerald-700 hover:underline">
        {ctaLabel} <ArrowRight className="w-4 h-4" />
      </Link>
      {status === 'active' ? null : (
        <p className="text-xs text-gray-500 mt-2 flex items-center gap-1.5">
          <Bot className="w-3.5 h-3.5" />
          Ativação em poucos cliques — a ligação final (WhatsApp e cobrança) é feita pela equipe na liberação do seu plano.
        </p>
      )}
    </div>
  )
}
