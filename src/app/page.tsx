'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { LOWEST_PAID_PRICE_LABEL, PLANS, formatPlanPrice } from '@/lib/plans'
import {
  CTA,
  FeatureCard,
  Hero,
  ProductCard,
  PublicFooter,
  PublicHeader,
  SectionIntro,
  icons,
} from '@/components/PublicLaunchPages'

export default function Home() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && user) router.push('/dashboard')
  }, [user, loading, router])

  if (loading) {
    return <div className="min-h-[60vh] flex items-center justify-center"><div className="w-12 h-12 rounded-full border-4 border-emerald-600 border-t-transparent animate-spin" /></div>
  }

  return (
    <main className="min-h-screen bg-white">
      <PublicHeader />

      <Hero
        eyebrow="MyDataMed + HealthWallet"
        title="Atenda. Fale. A IA organiza."
        subtitle="Tecnologia simples para consultórios e clínicas: voz que vira dado clínico, prontuário inteligente, receitas e documentos digitais, assinatura, envio ao paciente, teleconsulta, agenda e backoffice — sem transformar a rotina em um sistema complicado."
        primaryHref="/register"
        primaryLabel="Começar no MyDataMed"
        secondaryHref="/healthwallet"
        secondaryLabel="HealthWallet grátis"
      >
        <ProductCard />
      </Hero>

      <SectionIntro
        eyebrow="Menos trabalho administrativo"
        title="Tecnologia de clínica grande. Simples para consultório pequeno."
        text="O MyDataMed foi desenhado para reduzir cliques, digitação e ferramentas separadas. A IA organiza a informação; o profissional revisa, valida, assina e decide."
      />

      <section className="max-w-7xl mx-auto px-4 pb-16 grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        <FeatureCard icon={icons.Bot} title="Voz → dados" text="Transforme a conversa clínica em resumo, evolução e dados estruturados para revisão." />
        <FeatureCard icon={icons.FileText} title="Receita → assinatura → envio" text="Gere documentos no fluxo habilitado, revise, assine e entregue ao paciente digitalmente." />
        <FeatureCard icon={icons.MonitorSmartphone} title="Teleconsulta integrada" text="Atenda remotamente com agenda, histórico, prontuário e documentos conectados." />
        <FeatureCard icon={icons.CalendarDays} title="Agenda e operação" text="Pré-atendimento, retornos, cobrança, recibos e organização do consultório em um só lugar." />
      </section>

      <section className="max-w-7xl mx-auto px-4 pb-16 grid lg:grid-cols-2 gap-5">
        <div className="rounded-[2rem] bg-slate-950 text-white p-8 md:p-10">
          <icons.Stethoscope className="w-10 h-10 text-emerald-300 mb-5" />
          <p className="text-emerald-300 font-bold text-sm uppercase tracking-wide">Para profissionais e clínicas</p>
          <h2 className="text-3xl md:text-4xl font-bold mt-2">MyDataMed</h2>
          <p className="text-white/70 mt-4 text-lg">O consultório digital para atender, documentar, prescrever, assinar, enviar, acompanhar e administrar com menos trabalho manual.</p>
          <div className="grid sm:grid-cols-2 gap-3 mt-6">
            {['IA assistiva e voz', 'Prontuário eletrônico', 'Receitas e documentos', 'Teleconsulta e agenda'].map((item) => <div key={item} className="rounded-2xl bg-white/10 border border-white/10 p-3 text-sm">{item}</div>)}
          </div>
          <div className="flex flex-wrap gap-3 mt-8">
            <Link href="/mydatamed" className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 font-bold text-white hover:bg-emerald-600">Conhecer MyDataMed <icons.ArrowRight className="w-4 h-4" /></Link>
            <Link href="/planos" className="inline-flex items-center rounded-xl border border-white/15 bg-white/10 px-5 py-3 font-semibold text-white hover:bg-white/15">Planos a partir de {LOWEST_PAID_PRICE_LABEL}</Link>
          </div>
        </div>

        <div className="rounded-[2rem] bg-emerald-50 border border-emerald-100 p-8 md:p-10">
          <icons.WalletCards className="w-10 h-10 text-emerald-700 mb-5" />
          <p className="text-emerald-700 font-bold text-sm uppercase tracking-wide">Grátis para pacientes</p>
          <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mt-2">HealthWallet</h2>
          <p className="text-gray-600 mt-4 text-lg">A carteira de saúde do paciente: documentos, exames, medicamentos, histórico e compartilhamento autorizado. O paciente não paga para manter sua saúde organizada.</p>
          <div className="grid sm:grid-cols-2 gap-3 mt-6">
            {['Dados e documentos', 'Exames e medicamentos', 'Família e cuidadores', 'Compartilhamento autorizado'].map((item) => <div key={item} className="rounded-2xl bg-white border border-emerald-100 p-3 text-sm text-gray-700">{item}</div>)}
          </div>
          <Link href="/healthwallet" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 font-bold text-white hover:bg-slate-800">Conhecer HealthWallet <icons.ArrowRight className="w-4 h-4" /></Link>
        </div>
      </section>

      <section className="bg-gray-50 border-y border-gray-100 py-16">
        <div className="max-w-7xl mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <p className="text-emerald-700 font-bold text-sm uppercase tracking-wide mb-3">Planos simples</p>
            <h2 className="text-3xl md:text-5xl font-bold text-gray-900">Pague pela operação profissional. Não pelo paciente.</h2>
            <p className="text-gray-600 mt-4 text-lg">HealthWallet permanece grátis. O MyDataMed cresce com o volume e a complexidade da operação.</p>
          </div>
          <div className="grid lg:grid-cols-3 gap-4">
            {[
              { name: PLANS.start.name, price: formatPlanPrice(PLANS.start), text: '100 atendimentos assistidos/mês. IA, voz, prontuário, documentos, teleconsulta, agenda e financeiro essencial.' },
              { name: PLANS.pro.name, price: formatPlanPrice(PLANS.pro), text: '200 atendimentos assistidos/mês. CRM, automações, recepção e operação de clínica pequena.' },
              { name: PLANS.clinic.name, price: formatPlanPrice(PLANS.clinic), text: '400 atendimentos assistidos/mês. Maior franquia de IA, relatórios, equipe e operação gerencial.' },
            ].map((plan) => (
              <div key={plan.name} className="rounded-[2rem] bg-white border border-gray-100 shadow-sm p-7">
                <p className="text-emerald-700 font-bold">{plan.name}</p>
                <h3 className="text-3xl font-bold text-gray-900 mt-2">{plan.price}</h3>
                <p className="text-gray-600 mt-4">{plan.text}</p>
              </div>
            ))}
          </div>
          <div className="text-center mt-7">
            <Link href="/planos" className="inline-flex items-center gap-2 rounded-xl bg-slate-950 text-white px-6 py-3 font-semibold hover:bg-slate-800">Comparar planos <icons.ArrowRight className="w-4 h-4" /></Link>
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 py-16">
        <div className="rounded-[2rem] border border-blue-100 bg-blue-50 p-8 md:p-10 grid lg:grid-cols-[1fr_auto] gap-8 items-center">
          <div>
            <p className="text-blue-700 font-bold text-sm uppercase tracking-wide">Setor público</p>
            <h2 className="text-3xl md:text-4xl font-bold text-blue-950 mt-2">Uma camada complementar ao SUS, não mais um prontuário para substituir o que já existe.</h2>
            <p className="text-blue-900/75 mt-4 max-w-4xl">A entrada proposta é HealthWallet para o cidadão + visão longitudinal autorizada para profissionais + voz e organização de dados. Agenda, telessaúde e automações entram depois, como módulos opcionais do município.</p>
          </div>
          <Link href="/prefeituras" className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 text-white px-6 py-4 font-semibold hover:bg-blue-800">Ver proposta pública <icons.ArrowRight className="w-5 h-5" /></Link>
        </div>
      </section>

      <CTA
        title="Menos digitação. Mais tempo para cuidar."
        text="Comece com MyDataMed no consultório e deixe o HealthWallet gratuito acompanhar o paciente antes, durante e depois da consulta."
        href="/register"
        label="Criar conta profissional"
      />

      <PublicFooter />
    </main>
  )
}
