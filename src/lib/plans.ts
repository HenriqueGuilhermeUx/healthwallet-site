// Tabela única de planos do MyDataMed. Toda tela e toda cobrança leem daqui.
export type PlanCode = 'free' | 'start' | 'pro' | 'clinic'
export type PaidPlanCode = Exclude<PlanCode, 'free'>

export type Plan = {
  code: PlanCode
  name: string
  priceCents: number
  visits: number
  modoCredits: number
  description: string
}

export const TRIAL_DAYS = 15

export const PLANS: Record<PlanCode, Plan> = {
  free: {
    code: 'free',
    name: 'Free Dados',
    priceCents: 0,
    visits: 0,
    modoCredits: 0,
    description: 'Para entrar na rede MyDataMed e acessar dados que o paciente decide compartilhar.',
  },
  start: {
    code: 'start',
    name: 'Solo',
    priceCents: 9900,
    visits: 100,
    modoCredits: 0,
    description: 'Para o profissional que quer IA, voz, prontuário, documentos, teleconsulta, agenda e backoffice em uma jornada simples.',
  },
  pro: {
    code: 'pro',
    name: 'Clínica',
    priceCents: 22900,
    visits: 200,
    modoCredits: 500,
    description: 'Para clínicas pequenas que precisam de equipe, recepção, CRM, automações e operação integrada.',
  },
  clinic: {
    code: 'clinic',
    name: 'Clínica Pro',
    priceCents: 44900,
    visits: 400,
    modoCredits: 1200,
    description: 'Para operações maiores, com mais automação, indicadores, equipe e maior uso de IA.',
  },
}

export const PAID_PLAN_CODES: PaidPlanCode[] = ['start', 'pro', 'clinic']

export function isPaidPlanCode(value: unknown): value is PaidPlanCode {
  return typeof value === 'string' && (PAID_PLAN_CODES as string[]).includes(value)
}

export function formatPlanPrice(plan: Plan, withPeriod = true) {
  if (plan.priceCents === 0) return 'R$ 0'
  const reais = plan.priceCents / 100
  const value = Number.isInteger(reais)
    ? `R$ ${reais}`
    : `R$ ${reais.toFixed(2).replace('.', ',')}`
  return withPeriod ? `${value}/mês` : value
}

export const LOWEST_PAID_PRICE_LABEL = formatPlanPrice(PLANS.start)
