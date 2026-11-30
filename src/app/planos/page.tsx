'use client'

import Link from 'next/link'
import { ArrowRight, BadgeCheck, Building2, CheckCircle, HeartPulse, Sparkles, Stethoscope, Users, Zap } from 'lucide-react'

const plans = [
  {
    code: 'healthwallet',
    name: 'HealthWallet',
    price: 'R$ 0',
    seats: 'Para pacientes e famílias',
    description: 'A carteira de saúde permanece grátis: documentos, exames, medicamentos, histórico e compartilhamento autorizado.',
    icon: HeartPulse,
    cta: 'Conhecer HealthWallet',
    href: '/healthwallet',
    features: ['Carteira digital de saúde', 'Documentos e exames', 'Medicamentos e histórico', 'Família e cuidadores', 'Compartilhamento com consentimento'],
  },
  {
    code: 'solo',
    name: 'Solo',
    price: 'R$ 99/mês',
    seats: '1 profissional',
    description: 'Para o consultório que quer atender, documentar, prescrever e administrar sem juntar várias ferramentas.',
    icon: Stethoscope,
    cta: 'Começar no Solo',
    href: '/register?plan=solo',
    features: ['IA assistiva e voz → dados', 'Prontuário eletrônico', 'Receitas e documentos digitais', 'Assinatura e envio no fluxo habilitado', 'Teleconsulta', 'Agenda e pré-atendimento', 'Financeiro essencial'],
  },
  {
    code: 'clinic',
    name: 'Clínica',
    price: 'R$ 229/mês',
    seats: 'Até 5 profissionais',
    description: 'Para clínica pequena com equipe, recepção e necessidade de padronizar atendimento e operação.',
    icon: Building2,
    cta: 'Começar como clínica',
    href: '/register?plan=clinic',
    featured: true,
    features: ['Tudo do Solo', 'Até 5 profissionais', 'Recepção digital', 'Permissões por função', 'Agenda por profissional', 'CRM e retornos', 'Financeiro e visão da equipe'],
  },
  {
    code: 'clinic_pro',
    name: 'Clínica Pro',
    price: 'R$ 449/mês',
    seats: 'Até 10 profissionais',
    description: 'Para operação maior, com mais automação, indicadores e uso intensivo de IA.',
    icon: Zap,
    cta: 'Conhecer Clínica Pro',
    href: '/register?plan=clinic_pro',
    features: ['Tudo do Clínica', 'Até 10 profissionais', 'Maior franquia de IA', 'Automações de retorno', 'CRM avançado', 'Relatórios gerenciais', 'Fluxos de equipe e acompanhamento'],
  },
]

export default function PlanosPage() {
  return (
    <main className="max-w-7xl mx-auto px-4 py-10 space-y-12">
      <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 text-white p-8 md:p-14">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative max-w-4xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-emerald-100 mb-6">
            <Sparkles className="w-4 h-4" /> MyDataMed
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

      <section className="rounded-[2rem] bg-emerald-50 border border-emerald-100 p-8 md:p-10">
        <h2 className="text-2xl md:text-3xl font-bold text-emerald-950">A lógica é simples: pagar pelo trabalho que o sistema economiza.</h2>
        <p className="text-emerald-900/75 mt-3 max-w-4xl">
          O MyDataMed inclui uma franquia adequada de IA em cada plano. Uso extraordinário acima da franquia poderá ser cobrado por consumo, sem obrigar o consultório a subir de plano apenas por alguns atendimentos extras.
        </p>
      </section>

      <section className="grid lg:grid-cols-3 gap-5">
        <InfoCard title="Solo" text="Para o profissional que quer sair de agenda + papel + WhatsApp + ferramentas soltas e operar tudo em uma jornada simples." />
        <InfoCard title="Clínica" text="Para equipes pequenas que precisam de recepção, múltiplos profissionais, permissões e uma visão operacional única." />
        <InfoCard title="Clínica Pro" text="Para clínicas em crescimento que precisam de automação, indicadores, CRM e maior capacidade de IA." />
      </section>

      <section className="rounded-[2rem] bg-slate-950 text-white p-8 md:p-10 grid md:grid-cols-[1fr_auto] gap-6 items-center">
        <div>
          <h2 className="text-2xl md:text-3xl font-bold">HealthWallet continua grátis para o paciente.</h2>
          <p className="text-white/70 mt-2">A carteira gratuita melhora a continuidade do cuidado e torna o MyDataMed mais útil para o profissional sem criar barreira para o paciente.</p>
        </div>
        <Link href="/register" className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-4 text-white font-semibold hover:bg-emerald-600">
          Criar conta profissional <ArrowRight className="w-5 h-5" />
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
      <p className={`font-semibold mt-2 ${plan.featured ? 'text-emerald-200' : 'text-emerald-700'}`}>{plan.seats}</p>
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
