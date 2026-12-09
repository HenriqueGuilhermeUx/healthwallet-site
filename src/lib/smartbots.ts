// Ponte mínima MyDataMed ↔ SmartBots (draft — nada em produção).
//
// Regras duras desta ponte:
// - Nada aqui toca o Kapso: nenhum número é contratado, conectado ou alterado.
//   Sem número livre, o profissional entra na fila de espera.
// - O bot nunca diagnostica, prescreve, interpreta exame ou faz triagem
//   (triagem é ato de enfermagem/médico — COFEN 735/2024). Sintoma relatado
//   só é coletado para o pré-atendimento, com o script de bandeira vermelha.
// - Fonte única de agenda: Cal.com. Se o Cal.com não confirmar, o bot não confirma.
// - Nada é publicado, agendado, assinado ou cobrado sem aprovação do profissional.
// - Eventos bot → portal passam por POST /api/automation/event com
//   source_app 'smartbots' (ver src/app/api/smartbots/events/route.ts).

export const SMARTBOTS_FEATURE_KEY = 'crm_smartbots'

export type SmartbotsPlanEligibility = 'included' | 'addon' | 'unavailable'

/** Planos que incluem o bot (tabela do blueprint §2.4). */
export const SMARTBOTS_INCLUDED_PLANS = ['pro', 'clinic'] as const
/** Planos que podem contratar o bot como add-on. */
export const SMARTBOTS_ADDON_PLANS = ['start'] as const

/** Franquia de respostas por plano (add-on Start = R$ 99/mês, 500 respostas). */
export const SMARTBOTS_QUOTA: Record<string, { responsesPerMonth: number; whatsappNumbers: number }> = {
  pro: { responsesPerMonth: 500, whatsappNumbers: 1 },
  clinic: { responsesPerMonth: 1000, whatsappNumbers: 1 },
  start: { responsesPerMonth: 500, whatsappNumbers: 1 },
}

export const SMARTBOTS_ADDON_PRICE_CENTS = 9900
export const SMARTBOTS_TRIAL_RESPONSES = 100

export function smartbotsEligibility(planCode: string | null | undefined): SmartbotsPlanEligibility {
  if (!planCode) return 'unavailable'
  if ((SMARTBOTS_INCLUDED_PLANS as readonly string[]).includes(planCode)) return 'included'
  if ((SMARTBOTS_ADDON_PLANS as readonly string[]).includes(planCode)) return 'addon'
  return 'unavailable'
}

/** Eventos que o SmartBots emite para o portal (source_app: 'smartbots'). */
export const SMARTBOTS_EVENT_TYPES = [
  'smartbot.appointment_created',
  'smartbot.appointment_confirmed',
  'smartbot.appointment_rescheduled',
  'smartbot.appointment_cancelled',
  'smartbot.precheck_completed',
  'smartbot.handoff_requested',
] as const

export type SmartbotsEventType = (typeof SMARTBOTS_EVENT_TYPES)[number]

export function isSmartbotsEventType(value: unknown): value is SmartbotsEventType {
  return typeof value === 'string' && (SMARTBOTS_EVENT_TYPES as readonly string[]).includes(value)
}

/** Sinais que disparam o script de bandeira vermelha (nunca avaliados pelo bot). */
export const RED_FLAG_SIGNS = [
  'dor no peito',
  'dor torácica',
  'falta de ar grave',
  'desmaio',
  'sangramento intenso',
  'sintoma neurológico súbito',
  'pensamento de se machucar',
  'ideação suicida',
] as const

/** Mensagem exata do bot diante de um sinal de bandeira vermelha. */
export const RED_FLAG_SCRIPT =
  'Isso pode ser uma urgência. Ligue 192 (SAMU) ou vá ao pronto-socorro agora. ' +
  'Não consigo avaliar sintomas por aqui — quem avalia é um profissional de saúde, presencialmente. ' +
  'Se quiser, aviso a recepção da clínica para te acompanhar depois.'

/** Aviso fixo em toda conversa do bot da clínica. */
export const SMARTBOTS_DISCLAIMER =
  'Sou o assistente da clínica. Não faço diagnóstico, não prescrevo e não interpreto exames. ' +
  'Para qualquer sintoma, quem avalia é o profissional de saúde.'

/** As 5 respostas-padrão que o profissional revisa na ativação. */
export const SMARTBOTS_STANDARD_ANSWERS = {
  horarios: 'Atendemos de segunda a sexta, das 9h às 18h, e sábado, das 9h às 13h. Quer ver os horários disponíveis?',
  convenio: 'Atendemos particular e os convênios informados na página da clínica. Me diga qual é o seu plano que eu confirmo a cobertura com a recepção.',
  valores: 'Os valores variam por procedimento. A recepção confirma o valor exato para o seu caso — quer que eu peça para te chamarem?',
  endereco: 'O endereço e como chegar estão na página da clínica. Quer que eu te envie o link com o mapa?',
  retorno: 'Para marcar o retorno, me diga o dia e o período que prefere (manhã ou tarde) que eu vejo os horários.',
} as const

export type SmartbotsStandardAnswers = Record<keyof typeof SMARTBOTS_STANDARD_ANSWERS, string>

/** Passos da ativação em poucos cliques (linguagem simples, sem jargão). */
export const SMARTBOTS_ACTIVATION_STEPS = [
  {
    key: 'whatsapp',
    title: 'Conectar o WhatsApp',
    description: 'Ligue o número da clínica ao atendimento. Sem número livre, você entra na fila de espera.',
  },
  {
    key: 'agenda',
    title: 'Conectar a agenda',
    description: 'Use a agenda que você já tem no MyDataMed. O bot só confirma o que a agenda confirmar.',
  },
  {
    key: 'ligar',
    title: 'Revisar e ligar o bot',
    description: 'Confira as 5 respostas prontas, diga quem da recepção recebe os casos, e ligue o bot.',
  },
] as const
