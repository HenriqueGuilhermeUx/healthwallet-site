// Tabela única de planos do MyDataMed. Toda tela e toda cobrança leem daqui.
//
// Régua aprovada pelo Henrique (09/12/2026 — blueprint de módulos
// `mydatamed-modulos-smartbots-concierge-modo.md`, §6):
// Essencial R$ 97 / Profissional R$ 197 / Clínica R$ 397 por mês,
// trial de 14 dias sem cartão, anual paga 10/12.
// Códigos internos (start/pro/clinic) mantidos para não quebrar `plan_code`
// no banco, `?plan=` e assinaturas existentes; só o nome exibido mudou.
//
// Módulos (blueprint §6):
// - SmartBots (WhatsApp): incluído no Profissional (500 respostas/mês) e na
//   Clínica (1.000 respostas/mês); no Essencial é add-on R$ 99 (500 resp.)
//   ou R$ 149 (1.000 resp.); excedente R$ 0,15/resposta.
// - Motor Modo: 1 crédito = 1 peça. Profissional inclui Motor Essencial
//   (12 peças/mês); Clínica inclui Motor Presença (28 peças/mês);
//   Essencial contrata como add-on R$ 97/mês (13 peças).
// - NexOffice Health (gestão): incluído no Profissional e na Clínica.
// - NF via TaxAgent (franquia 50/mês) e Módulo Financeiro PJ: incluídos
//   na Clínica; Financeiro PJ é add-on R$ 49/mês nos demais.
export type PlanCode = 'free' | 'start' | 'pro' | 'clinic'
export type PaidPlanCode = Exclude<PlanCode, 'free'>

export type Plan = {
  code: PlanCode
  name: string
  priceCents: number
  visits: number
  modoCredits: number // peças de marketing/mês (1 crédito = 1 peça)
  smartbotsResponses: number // respostas SmartBots incluídas/mês (0 = só como add-on)
  description: string
}

// Trial de 14 dias, sem cartão: o fluxo de trial (start-trial) não captura
// cartão; a cobrança após o trial é via Pix (Woovi).
export const TRIAL_DAYS = 14

// Anual: paga 10 meses e usa 12. O checkout anual ainda não existe — a
// cobrança atual é mensal via Woovi; estas constantes deixam a regra pronta
// para quando o checkout anual for implementado.
export const ANNUAL_MONTHS = 12
export const ANNUAL_PAID_MONTHS = 10

export const SMARTBOTS_ADDON = {
  responses500Cents: 9900, // R$ 99/mês — lançamento, 500 respostas
  responses1000Cents: 14900, // R$ 149/mês — 1.000 respostas
  extraResponseCents: 15, // R$ 0,15 por resposta excedente
  extraNumberCents: 4900, // R$ 49/mês por número WhatsApp adicional
  trialResponses: 100, // respostas incluídas no trial de 14 dias
} as const

export const MODO_ADDON_CENTS = 9700 // R$ 97/mês — Motor Essencial avulso (13 peças)

export const FINANCEIRO_PJ_ADDON_CENTS = 4900 // R$ 49/mês — Módulo Financeiro PJ (incluído na Clínica)

export const PLANS: Record<PlanCode, Plan> = {
  free: {
    code: 'free',
    name: 'Free Dados',
    priceCents: 0,
    visits: 0,
    modoCredits: 0,
    smartbotsResponses: 0,
    description: 'Para entrar na rede MyDataMed e acessar dados que o paciente decide compartilhar.',
  },
  start: {
    code: 'start',
    name: 'Essencial',
    priceCents: 9700,
    visits: 100,
    modoCredits: 0,
    smartbotsResponses: 0,
    description: 'Para começar com consultório digital, agenda, página, IA, CRM e backoffice. SmartBots (R$ 99/149) e Motor Modo (R$ 97) como add-ons.',
  },
  pro: {
    code: 'pro',
    name: 'Profissional',
    priceCents: 19700,
    visits: 200,
    modoCredits: 12,
    smartbotsResponses: 500,
    description: 'Para operar e crescer: SmartBots incluído (500 respostas/mês), Motor Modo Essencial (12 peças/mês) e NexOffice Health (gestão).',
  },
  clinic: {
    code: 'clinic',
    name: 'Clínica',
    priceCents: 39700,
    visits: 400,
    modoCredits: 28,
    smartbotsResponses: 1000,
    description: 'Para clínicas/equipes: SmartBots incluído (1.000 respostas/mês), Motor Modo Presença (28 peças/mês), gestão multi-profissional e NF (franquia 50/mês).',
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

// Total do plano anual (paga ANNUAL_PAID_MONTHS, usa ANNUAL_MONTHS).
export function annualTotalCents(plan: Plan) {
  return plan.priceCents * ANNUAL_PAID_MONTHS
}

export const LOWEST_PAID_PRICE_LABEL = formatPlanPrice(PLANS.start)
