// Motor Modo dentro do MyDataMed (draft — nada em produção).
//
// Posicionamento (decisão do Henrique): a Modo é creditada, não escondida.
// Selo explícito "powered by Modo" no /modo e nas peças aprovadas.
// O MyDataMed fatura; a Modo não cobra o profissional duas vezes.
// Nada publica sem aprovação do profissional.
//
// Regra de crédito unificada: 1 crédito = 1 peça. O /modo antigo cobrava
// 8–10 créditos por prompt; a régua nova cobra 1 crédito por peça aprovada.
// Os valores do catálogo (500/1.200 créditos) ainda precisam ser redefinidos
// pelo Henrique — ver blueprint §0. Este arquivo só define a unidade.

export const MODO_BRAND_LABEL = 'powered by Modo'
export const MODO_CREDIT_UNIT = '1 crédito = 1 peça'

/** Peças por mês incluídas em cada plano MyDataMed (régua Modo espelhada). */
export const MODO_PLAN_PIECES: Record<string, number> = {
  start: 0,
  pro: 12,
  clinic: 28,
}

/** Variáveis de ambiente da ponte (nunca commitar valores). */
export const MODO_INTERNAL_API_URL_ENV = 'MODO_INTERNAL_API_URL'
export const MODO_SERVICE_KEY_ENV = 'MYDATAMED_SERVICE_KEY'

/** Caminho da API interna da Modo para o MyDataMed (molde NexOffice). */
export const MODO_INTERNAL_API_PREFIX = '/api/v1/internal/mydatamed/marketing/v1'

/**
 * Publicação direta no Instagram de clientes externos está travada até o
 * Meta App Review (Advanced Access + screencasts). Até lá, o fluxo real é
 * baixar a peça aprovada e postar manualmente. Nunca vender como pronta.
 */
export const MODO_DIRECT_PUBLISHING_BLOCKED_NOTE =
  'A publicação direta no Instagram ainda depende da liberação do Meta. Por enquanto, você baixa a peça aprovada e posta.'

/** Vídeo com avatar: código existe, mas sem chaves HeyGen — não vender como pronto. */
export const MODO_AVATAR_VIDEO_NOTE =
  'Vídeo com avatar ainda não está disponível: falta configurar o provedor de vídeo.'
