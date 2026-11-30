'use client'

import Link from 'next/link'
import { ArrowRight, BadgeCheck, Building2, CheckCircle, HeartPulse, Sparkles, Stethoscope, Users, Zap } from 'lucide-react'
import { PLANS, formatPlanPrice } from '@/lib/plans'

const plans = [
  {
    code: 'healthwallet',
    name: 'HealthWallet',
    price: 'R$ 0',
    visits: 'Para pacientes e famílias',
    description: 'A carteira de saúde permanece grátis: documentos, exames, medicamentos, histórico e compartilhamento autorizado.',
    icon: HeartPulse,
    cta: 'Conhecer HealthWallet',
    href: '/healthwallet',
    features: ['Carteira digital de saúde', 'Documentos e exames', 'Medicamentos e histórico', 'Família e cuidadores', 'Compartilhamento com consentimento'],
  },
  {
    code: 'start',
    name: PLANS.start.name,
    price: formatPlanPrice(PLANS.start),
    visits: `${PLANS.start.visits} atendimentos assistidos/mês`,
    description: PLANS.start.description,
    icon: Stethoscope,
    cta: 'Começar no Solo',
    href: '/register?plan=start',
    features: ['IA assistiva e voz → dados', 'Prontuário eletrônico', 'Receitas e documentos digitais', 'Assinatura e envio no fluxo habilitado', 'Teleconsulta', 'Agenda e pré-atendimento', 'Financeiro essencial'],
  },
  {
    code: 'pro',
    name: PLANS.pro.name,
    price: formatPlanPrice(PLANS.pro),
    visits: `${PLANS.pro.visits} atendimentos assistidos/mês`,
    description: PLANS.pro.description,
    icon: Zap,
    cta: 'Começar como clínica',
    href: '/register?plan=pro',
    featured: true,
    features: ['Tudo do Solo', 'Recepção digital', 'Permissões por função', 'CRM e retornos', 'Automações', 'Fluxo de caixa e relatórios', 'Franquia MODO'],
  },
  {
    code: 'clinic',
    name: PLANS.clinic.name,
    price: formatPlanPrice(PLANS.clinic),
    visits: `${PLANS.clinic.visits} atendimentos assistidos/mês`,
    description: PLANS.clinic.description,
    icon: Building2,
    cta: 'Conhecer Clínica Pro',
    href: '/register?plan=clinic',
    features: ['Tudo do Clínica', 'Maior franquia de IA', 'Mais créditos MODO', 'Relatórios gerenciais', 'Operação de equipe', 'CRM avançado', 'Recepção e gestão clínica'],
  },
]

export default function PlanosPage() {
  return (
    <main className="max-w-7xl mx-auto px-4 py-10 space-y-12">
      <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 text-white p-8 md:p-14">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative max-w-4xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-emerald-100 mb-6">
            <Sparkles className="w-4 h-4" /> MyDataMed Consultório Digital
          </div>
          <h1 className="text-4xl md:text-6xl font-bold leading-tight">Planos simples para consultórios e clínicas pequenas.</h1>
          <p className="text-white/75 text-lg md:text-xl mt-5">
            O paciente usa o HealthWallet gratuitamente. A cobrança acontece na operação profissional: IA, voz, prontuário, documentos, teleconsulta, agenda, recepção e gestão.
          </p>
        </div>
      </section>

      <section className="grid lg:grid-cols-4 gap-5">
        {plans.map((plan) => <PlanCard key={plan.code} plan={plan} />)}
      </section>

      <section className="grid lg:grid-cols-3 gap-5">
        <InfoCard title={PLANS.start.name} text="Para o profissional que quer sair de agenda + papel + WhatsApp + ferramentas soltas e operar tudo em uma jornada simples." />
        <InfoCard title={PLANS.pro.name} text="Para clínicas pequenas que precisam de recepção, equipe, CRM e uma visão operacional única." />
        <InfoCard title={PLANS.clinic.name} text="Para clínicas em crescimento que precisam de automação, indicadores e maior capacidade de IA." />
      </section>

      <section className="rounded-[2rem] bg-emerald-50 border border-emerald-100 p-8 md:p-10 grid md:grid-cols-[1fr_auto] gap-6 items-center">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold text-emerald-950">HealthWallet continua grátis para o paciente.</h2>
          <p className="text-emerald-900/75 mt-2">
            A carteira gratuita melhora a continuidade do cuidado e torna o MyDataMed mais útil sem criar barreira para o paciente.
          </p>
        </div>
        <Link href="/register" className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-6 py-4 text-white font-semibold hover:bg-emerald-800">
          Criar conta <ArrowRight className="w-5 h-5" />
        </Link>
      </section>
    </main>
  )
}

function PlanCard({ plan }: any) {
  const Icon = plan.icon
  return (
    <article className={`rounded-[2rem] border p-6 shadow-sm ${plan.featured ? 'bg-slate-950 text-white border-slate-900 scale-[1.02]' : 'bg-white border-gray-100'}`}>
      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-5 ${plan.featured ? 'bg-emerald-400 text-slate-950' : 'bg-emerald-50 text-emerald-700'}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-bold">{plan.name}</h2>
        {plan.featured && <BadgeCheck className="w-5 h-5 text-emerald-300" />}
      </div>
      <p className="text-3xl font-bold mt-3">{plan.price}</p>
      <p className={`font-semibold mt-2 ${plan.featured ? 'text-emerald-200' : 'text-emerald-700'}`}>{plan.visits}</p>
      <p className={`text-sm mt-3 min-h-[72px] ${plan.featured ? 'text-white/65' : 'text-gray-600'}`}>{plan.description}</p>
      <div className="space-y-2 mt-5 mb-6">
        {plan.features.map((feature: string) => (
          <div key={feature} className="flex items-start gap-2 text-sm">
            <CheckCircle className={`w-4 h-4 mt-0.5 flex-shrink-0 ${plan.featured ? 'text-emerald-300' : 'text-emerald-600'}`} />
            <span className={plan.featured ? 'text-white/80' : 'text-gray-700'}>{feature}</span>
          </div>
        ))}
      </div>
      <Link href={plan.href} className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 font-semibold ${plan.featured ? 'bg-white text-slate-950 hover:bg-emerald-50' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}>
        {plan.cta} <ArrowRight className="w-4 h-4" />
      </Link>
    </article>
  )
}

function InfoCard({ title, text }: any) {
  return <div className="rounded-3xl bg-white border border-gray-100 p-6 shadow-sm"><Users className="w-7 h-7 text-emerald-700 mb-4" /><h3 className="font-bold text-gray-900 text-xl">{title}</h3><p className="text-gray-600 mt-2 text-sm leading-relaxed">{text}</p></div>
}
