import {
  CTA,
  FeatureGrid,
  Hero,
  PublicFooter,
  PublicHeader,
  SectionIntro,
  Steps,
  icons,
} from '@/components/PublicLaunchPages'
import { PLANS, formatPlanPrice } from '@/lib/plans'

const doctorFeatures = [
  { icon: icons.Bot, title: 'Voz que vira dado', text: 'Fale naturalmente e transforme a consulta em resumo, evolução e informação estruturada para revisão.' },
  { icon: icons.Stethoscope, title: 'Prontuário inteligente', text: 'Registre, revise e acompanhe a evolução sem entregar a decisão clínica para a IA.' },
  { icon: icons.FileText, title: 'Receitas e documentos', text: 'Gere, revise, assine no fluxo habilitado e envie documentos ao paciente digitalmente.' },
  { icon: icons.MonitorSmartphone, title: 'Teleconsulta integrada', text: 'Atenda remotamente com agenda, histórico e documentação conectados.' },
  { icon: icons.CalendarDays, title: 'Agenda e retornos', text: 'Organize consultas, retornos e pré-atendimento para reduzir trabalho administrativo.' },
  { icon: icons.Banknote, title: 'Financeiro simples', text: 'Cobranças, recibos e controle essencial sem depender de planilhas soltas.' },
]

export default function ParaMedicosPage() {
  return (
    <main className="min-h-screen bg-white">
      <PublicHeader />
      <Hero
        eyebrow="Para médicos"
        title="Atenda. Fale. Revise. Assine. Envie."
        subtitle="O MyDataMed reduz digitação e troca de ferramentas com voz → dados, prontuário inteligente, receitas e documentos, assinatura, envio ao paciente, teleconsulta, agenda e backoffice."
        primaryHref="/register"
        primaryLabel="Criar meu consultório"
        secondaryHref="/planos"
        secondaryLabel="Ver planos"
      />

      <SectionIntro
        eyebrow="Dor real"
        title="Formar-se é uma etapa. Começar a atender com estrutura é outra."
        text="Muitos médicos precisam montar presença digital, organizar agenda, receber pacientes, cobrar, emitir recibos, documentar consulta e acompanhar retornos — tudo ao mesmo tempo. O MyDataMed entrega essa base em um só lugar."
      />
      <FeatureGrid features={doctorFeatures} />

      <section className="bg-slate-950 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 grid lg:grid-cols-3 gap-4">
          {[
            { title: PLANS.start.name, price: formatPlanPrice(PLANS.start), text: `${PLANS.start.visits} atendimentos assistidos/mês com IA, voz, prontuário, documentos, teleconsulta, agenda e financeiro essencial.` },
            { title: PLANS.pro.name, price: formatPlanPrice(PLANS.pro), text: `${PLANS.pro.visits} atendimentos assistidos/mês com CRM, automações e operação de clínica pequena.` },
            { title: PLANS.clinic.name, price: formatPlanPrice(PLANS.clinic), text: `${PLANS.clinic.visits} atendimentos assistidos/mês, maior franquia de IA, equipe e relatórios.` },
          ].map((plan) => (
            <div key={plan.title} className="rounded-3xl bg-white/10 border border-white/10 p-6">
              <p className="text-emerald-300 font-bold text-xl">{plan.title}</p>
              <h3 className="text-3xl font-bold mt-2">{plan.price}</h3>
              <p className="text-white/70 mt-4">{plan.text}</p>
            </div>
          ))}
        </div>
      </section>

      <SectionIntro
        eyebrow="Jornada"
        title="Do cadastro ao prontuário em poucos passos."
        text="A experiência foi desenhada para médicos que querem começar rápido, sem perder controle sobre documentação, responsabilidade profissional e operação financeira."
      />
      <Steps items={[
        { title: 'Crie sua estrutura', text: 'Escolha plano, complete cadastro, monte página pública, biolink, serviços e dados comerciais.' },
        { title: 'Receba pacientes', text: 'Agende, cobre, envie pré-atendimento e receba o paciente por QR Code quando fizer sentido.' },
        { title: 'Atenda e documente', text: 'Use consulta assistida, revise o prontuário, gere recibo e acompanhe retorno.' },
      ]} />

      <section className="max-w-7xl mx-auto px-4 py-16">
        <div className="rounded-[2rem] bg-amber-50 border border-amber-100 p-6 md:p-8 flex gap-4">
          <icons.ShieldCheck className="w-8 h-8 text-amber-700 flex-shrink-0" />
          <div>
            <h2 className="text-2xl font-bold text-gray-900">IA assistiva, não substitutiva.</h2>
            <p className="text-gray-700 mt-2">A IA do MyDataMed é apoio operacional e documental. O médico revisa, edita, valida, assina e assume a decisão final dentro do seu escopo profissional.</p>
          </div>
        </div>
      </section>

      <CTA
        title="Comece com estrutura profissional."
        text="Monte sua presença, organize agenda, atenda, cobre, documente e acompanhe pacientes com o MyDataMed."
        href="/register"
        label="Criar conta agora"
      />
      <PublicFooter />
    </main>
  )
}
