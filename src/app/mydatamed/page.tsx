import {
  CTA,
  FeatureGrid,
  Hero,
  ProductCard,
  PublicFooter,
  PublicHeader,
  SectionIntro,
  Steps,
  mdFeatures,
  icons,
} from '@/components/PublicLaunchPages'
import { CheckCircle } from 'lucide-react'

export default function MyDataMedPage() {
  return (
    <main className="min-h-screen bg-white">
      <PublicHeader />
      <Hero
        eyebrow="MyDataMed"
        title="Atenda. Fale. Revise. Assine. Envie."
        subtitle="Um consultório digital simples para profissionais e clínicas pequenas: voz que vira dado clínico, prontuário inteligente, receitas e documentos digitais, teleconsulta, agenda e backoffice em uma única jornada."
        primaryHref="/register"
        primaryLabel="Começar no MyDataMed"
        secondaryHref="/planos"
        secondaryLabel="Ver planos"
      >
        <ProductCard />
      </Hero>

      <SectionIntro
        eyebrow="Produto"
        title="Menos digitação. Mais tempo para cuidar."
        text="O MyDataMed usa IA para reduzir o trabalho administrativo sem tirar o profissional do controle. A tecnologia organiza a informação; o profissional revisa, corrige, valida, assina e decide."
      />
      <FeatureGrid features={mdFeatures} />

      <section className="bg-slate-950 text-white py-16">
        <div className="max-w-7xl mx-auto px-4 grid lg:grid-cols-[0.9fr_1.1fr] gap-10 items-center">
          <div>
            <p className="text-emerald-300 font-bold text-sm uppercase tracking-wide mb-3">Do atendimento ao paciente</p>
            <h2 className="text-3xl md:text-5xl font-bold leading-tight">Receitas e documentos não são um detalhe. São parte central da consulta.</h2>
            <p className="text-white/65 mt-5 text-lg">O profissional pode sair da consulta com o registro organizado, gerar o documento necessário, revisar, assinar no fluxo habilitado e enviar ao paciente digitalmente.</p>
          </div>
          <div className="rounded-[2rem] bg-white/10 border border-white/10 p-5 space-y-3">
            {[
              'A consulta ou ditado vira informação estruturada para revisão',
              'Prontuário e evolução permanecem sob validação do profissional',
              'Receitas, pedidos, relatórios e documentos entram no mesmo fluxo',
              'Assinatura digital conforme a modalidade habilitada para o documento',
              'Envio digital ao paciente sem depender de impressão',
              'Histórico fica organizado para retorno e continuidade',
            ].map((item) => (
              <div key={item} className="flex items-start gap-3 rounded-2xl bg-white/10 p-3">
                <CheckCircle className="w-5 h-5 text-emerald-300 mt-0.5" />
                <span className="text-white/85">{item}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="max-w-7xl mx-auto px-4 py-16">
        <div className="rounded-[2rem] bg-emerald-50 border border-emerald-100 p-8 md:p-10 grid lg:grid-cols-[1fr_0.9fr] gap-8 items-center">
          <div>
            <p className="text-emerald-700 font-bold text-sm uppercase tracking-wide mb-3">IA que trabalha por trás</p>
            <h2 className="text-3xl md:text-5xl font-bold text-gray-900 leading-tight">O profissional não precisa aprender a trabalhar para o software.</h2>
            <p className="text-gray-600 mt-5 text-lg">Fale naturalmente. O MyDataMed organiza resumo, evolução, estrutura clínica, documentos e próximos passos para revisão. O objetivo é transformar minutos de digitação em segundos de conferência.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="rounded-3xl bg-white border border-emerald-100 p-5"><icons.Bot className="w-7 h-7 text-emerald-700 mb-4" /><h3 className="font-bold text-gray-900">Voz → dados</h3><p className="text-sm text-gray-600 mt-2">A conversa deixa de ser apenas áudio e vira informação utilizável.</p></div>
            <div className="rounded-3xl bg-white border border-emerald-100 p-5"><icons.Stethoscope className="w-7 h-7 text-emerald-700 mb-4" /><h3 className="font-bold text-gray-900">Revisão profissional</h3><p className="text-sm text-gray-600 mt-2">Nada é tratado como decisão automática: o profissional valida o resultado.</p></div>
            <div className="rounded-3xl bg-white border border-emerald-100 p-5"><icons.FileText className="w-7 h-7 text-emerald-700 mb-4" /><h3 className="font-bold text-gray-900">Documentos no fluxo</h3><p className="text-sm text-gray-600 mt-2">Receita, pedido, relatório e registro conectados ao atendimento.</p></div>
            <div className="rounded-3xl bg-white border border-emerald-100 p-5"><icons.MonitorSmartphone className="w-7 h-7 text-emerald-700 mb-4" /><h3 className="font-bold text-gray-900">Teleconsulta</h3><p className="text-sm text-gray-600 mt-2">Atendimento remoto dentro da mesma jornada de dados e documentação.</p></div>
          </div>
        </div>
      </section>

      <SectionIntro
        eyebrow="Como funciona"
        title="Uma jornada curta: atender, revisar e seguir."
        text="O MyDataMed organiza o trabalho antes, durante e depois da consulta para reduzir troca de ferramentas e retrabalho."
      />
      <Steps items={[
        { title: 'Prepare o atendimento', text: 'Agenda, pré-atendimento, contexto compartilhado pelo paciente e teleconsulta quando necessário.' },
        { title: 'Atenda e fale', text: 'Use voz e IA assistiva para organizar o registro clínico, sem substituir julgamento profissional.' },
        { title: 'Revise, assine e envie', text: 'Finalize prontuário e documentos, assine no fluxo habilitado e entregue ao paciente.' },
      ]} />

      <CTA
        title="Tecnologia que desaparece para o cuidado aparecer."
        text="Comece com uma operação simples para atender, documentar, prescrever, assinar e acompanhar sem transformar o consultório em um projeto de TI."
        href="/register"
        label="Criar conta no MyDataMed"
      />
      <PublicFooter />
    </main>
  )
}
