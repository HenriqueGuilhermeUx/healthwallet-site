'use client'

import Link from 'next/link'
import {
  ArrowRight,
  Building2,
  CheckCircle,
  ClipboardCheck,
  FileText,
  HeartPulse,
  Landmark,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users,
  Video,
} from 'lucide-react'

const phaseOne = [
  'HealthWallet gratuito para cidadãos e famílias',
  'Linha do tempo e sumário de saúde organizados pelo cidadão',
  'Visão profissional autorizada durante o atendimento',
  'CPF/CNS como identificadores quando necessários, sem substituir cadastros oficiais',
  'Voz e IA para transformar atendimento em dados estruturados para revisão',
  'Documentos, orientações e continuidade do cuidado',
]

const phaseTwo = [
  'Agenda e confirmação de atendimento',
  'Teleconsulta e teleorientação',
  'Campanhas e lembretes para grupos prioritários',
  'Acompanhamento de retornos e pendências',
  'CRM de saúde para programas municipais',
  'Integrações progressivas com sistemas locais',
]

export default function PrefeiturasPage() {
  return (
    <main className="max-w-7xl mx-auto px-4 py-10 space-y-14">
      <header className="flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center">
            <Landmark className="w-6 h-6" />
          </div>
          <div>
            <p className="font-bold text-gray-900">MyDataMed Institucional</p>
            <p className="text-xs text-gray-500">Municípios e Secretarias de Saúde</p>
          </div>
        </Link>
        <Link href="/proposta-municipal" className="inline-flex px-4 py-2 rounded-xl bg-emerald-600 text-white font-medium hover:bg-emerald-700">Proposta de piloto</Link>
      </header>

      <section className="relative overflow-hidden rounded-[2rem] bg-slate-950 text-white p-8 md:p-14">
        <div className="absolute -right-16 -top-20 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative grid lg:grid-cols-[1.08fr_0.92fr] gap-10 items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-emerald-100 mb-6">
              <Sparkles className="w-4 h-4" />
              Camada complementar de saúde digital
            </div>
            <h1 className="text-4xl md:text-6xl font-bold leading-tight">Não substituir o e-SUS. Completar a jornada do cidadão.</h1>
            <p className="text-lg text-white/75 mt-5 max-w-3xl">
              A proposta inicial é simples: HealthWallet gratuito para o cidadão, visão longitudinal autorizada para profissionais e inteligência para transformar dados dispersos em contexto útil no atendimento. Agenda, telemedicina e automações entram depois, quando o município quiser ampliar o piloto.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 mt-8">
              <Link href="/proposta-municipal" className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-4 font-semibold text-white hover:bg-emerald-600">
                Abrir proposta de piloto <ArrowRight className="w-5 h-5" />
              </Link>
              <Link href="/healthwallet" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 border border-white/15 px-6 py-4 font-semibold text-white hover:bg-white/15">Conhecer HealthWallet</Link>
            </div>
          </div>

          <div className="rounded-3xl bg-white/10 border border-white/10 p-5 backdrop-blur">
            <div className="rounded-2xl bg-white text-gray-900 p-5 shadow-2xl space-y-3">
              <p className="text-sm text-gray-500">Piloto recomendado</p>
              {[
                ['1 UBS ou 1 programa', 'Escopo pequeno, mensurável e de baixo risco'],
                ['Cidadão usa HealthWallet', 'Dados e documentos ficam mais organizados'],
                ['Profissional vê com autorização', 'Contexto longitudinal no momento do cuidado'],
                ['Município mede impacto', 'Tempo, adesão, retorno, faltas e continuidade'],
              ].map(([title, text], index) => (
                <div key={title} className="flex gap-3 rounded-2xl border bg-gray-50 p-3">
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-sm flex-shrink-0">{index + 1}</div>
                  <div><p className="font-semibold text-gray-900 text-sm">{title}</p><p className="text-xs text-gray-500 mt-1">{text}</p></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-[2rem] bg-blue-50 border border-blue-100 p-8 md:p-10">
        <div className="max-w-4xl">
          <p className="text-blue-700 font-bold text-sm uppercase tracking-wide">Posicionamento</p>
          <h2 className="text-3xl md:text-4xl font-bold text-blue-950 mt-2">Uma visão longitudinal dinâmica, não um segundo prontuário obrigatório.</h2>
          <p className="text-blue-900/75 mt-4 text-lg">
            O PEC e-SUS APS e os sistemas oficiais continuam sendo as referências operacionais do município. O MyDataMed/HealthWallet entra como camada de organização, compartilhamento autorizado, continuidade e experiência digital do cidadão, com integração à RNDS/FHIR como direção de interoperabilidade — não como promessa de substituição imediata.
          </p>
        </div>
      </section>

      <section className="space-y-8">
        <div className="text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 mb-4">
            <ClipboardCheck className="w-4 h-4" /> Fase 1
          </div>
          <h2 className="text-3xl md:text-4xl font-bold text-gray-900">Entrar pelo que é novo e complementar.</h2>
          <p className="text-gray-600 mt-3">Primeiro provar valor com dados organizados, acesso autorizado e menos perda de contexto entre cidadão e profissional.</p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {phaseOne.map((item) => <CheckCard key={item} text={item} />)}
        </div>
      </section>

      <section className="rounded-[2rem] bg-slate-950 text-white p-8 md:p-12">
        <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-emerald-200 mb-4">
              <Building2 className="w-4 h-4" /> Fase 2
            </div>
            <h2 className="text-3xl md:text-4xl font-bold">Depois que o município comprovar valor, expandir módulos.</h2>
            <p className="text-white/70 mt-4">Agenda e telessaúde fazem sentido, mas não precisam ser a porta de entrada. Elas entram como expansão do piloto, evitando disputa direta com sistemas já implantados.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {phaseTwo.map((item) => <CheckDark key={item} text={item} />)}
          </div>
        </div>
      </section>

      <section className="grid lg:grid-cols-3 gap-5">
        <Pillar icon={HeartPulse} title="Para o cidadão" text="HealthWallet gratuito, família, documentos, exames, medicamentos e histórico mais acessível." />
        <Pillar icon={Stethoscope} title="Para o profissional" text="Visão autorizada, contexto longitudinal, voz → dados, documentos e continuidade do atendimento." />
        <Pillar icon={Landmark} title="Para a gestão" text="Pilotos mensuráveis por UBS, população ou programa, com indicadores de adoção e continuidade." />
      </section>

      <section className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-[2rem] bg-white border border-gray-100 shadow-sm p-7 md:p-8">
          <ShieldCheck className="w-9 h-9 text-emerald-700 mb-4" />
          <h2 className="text-2xl font-bold text-gray-900">Interoperabilidade como requisito, não slogan.</h2>
          <p className="text-gray-600 mt-3">A arquitetura pública deve evoluir para padrões e credenciamento exigidos pela RNDS, com consentimento, segurança, rastreabilidade e integração progressiva. Não venderemos integração que ainda não foi homologada.</p>
        </div>
        <div className="rounded-[2rem] bg-white border border-gray-100 shadow-sm p-7 md:p-8">
          <Video className="w-9 h-9 text-emerald-700 mb-4" />
          <h2 className="text-2xl font-bold text-gray-900">Telessaúde como expansão.</h2>
          <p className="text-gray-600 mt-3">Teleconsulta, teleorientação e acompanhamento remoto são valiosos para áreas remotas e filas, mas entram depois do núcleo de dados e continuidade estar funcionando.</p>
        </div>
      </section>

      <section className="rounded-[2rem] bg-gradient-to-br from-gray-50 to-emerald-50 p-8 md:p-12">
        <div className="grid lg:grid-cols-[1fr_auto] gap-8 items-center">
          <div>
            <p className="text-emerald-700 font-bold text-sm uppercase tracking-wide">Próximo passo</p>
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mt-2">Um piloto público que consiga provar valor em 90 dias.</h2>
            <p className="text-gray-600 mt-4 max-w-4xl">Escolher uma UBS, população prioritária ou programa municipal. Medir adoção, tempo economizado, retorno, faltas, dados disponíveis no atendimento e satisfação de cidadão e profissional. Só então expandir agenda, telessaúde e automações.</p>
          </div>
          <Link href="/proposta-municipal" className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 text-white px-6 py-4 font-semibold hover:bg-emerald-700">Abrir proposta municipal <ArrowRight className="w-5 h-5" /></Link>
        </div>
      </section>
    </main>
  )
}

function Pillar({ icon: Icon, title, text }: any) {
  return <div className="rounded-3xl bg-white border border-gray-100 shadow-sm p-6"><div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-4"><Icon className="w-6 h-6" /></div><h3 className="font-bold text-gray-900 text-lg">{title}</h3><p className="text-gray-600 text-sm leading-relaxed mt-2">{text}</p></div>
}

function CheckCard({ text }: any) {
  return <div className="rounded-2xl bg-white border border-gray-100 p-5 text-gray-700 flex gap-3 shadow-sm"><CheckCircle className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" /><span>{text}</span></div>
}

function CheckDark({ text }: any) {
  return <div className="rounded-2xl bg-white/10 border border-white/10 p-4 text-sm text-white/85 flex gap-2"><CheckCircle className="w-4 h-4 text-emerald-300 mt-0.5 flex-shrink-0" /><span>{text}</span></div>
}
