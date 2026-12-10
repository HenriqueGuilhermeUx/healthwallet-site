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

// ---------------------------------------------------------------------------
// Cliente Modo no portal (Maya Nível 2) — bridge MyDataMed da Modo (PR #204,
// só-proposta). Espelha o padrão nexoffice-marketing-routes: auth por service
// key (MYDATAMED_SERVICE_KEY), só rascunho, publishing: false — nada publica
// sem a aprovação do profissional, e a publicação direta no Instagram segue
// travada até o Meta App Review.
// Contrato esperado do bridge: POST {base}{prefix}/pieces com
// { professional_user_id, topic, brief, status: 'draft', publishing: false }
// → 2xx com { piece_id } ou { id }. O bridge ainda está em draft no repo
// Modo — validar o contrato quando ele sair de draft; qualquer divergência
// volta como 502 bridge_unavailable, nunca como sucesso fingido.
// Sem MODO_INTERNAL_API_URL + MYDATAMED_SERVICE_KEY, o bridge não está
// configurado: a rota /api/modo/pieces responde 503 bridge_not_configured e
// a Maya volta a copiar o brief (comportamento do Nível 1).
// ---------------------------------------------------------------------------

export type ModoPieceDraftInput = {
  professionalUserId: string
  topic: string
  brief: string
}

export type ModoPieceDraftResult =
  | { ok: true; pieceId: string | null }
  | { ok: false; error: string; status?: number }

export function getModoBridgeConfig(): { baseUrl: string; serviceKey: string } | null {
  const baseUrl = String(process.env.MODO_INTERNAL_API_URL || '').trim().replace(/\/$/, '')
  const serviceKey = String(process.env.MYDATAMED_SERVICE_KEY || '').trim()
  if (!baseUrl || !serviceKey) return null
  return { baseUrl, serviceKey }
}

/** Cria o rascunho da peça no bridge da Modo. Nunca publica. */
export async function createModoPieceDraft(input: ModoPieceDraftInput): Promise<ModoPieceDraftResult> {
  const config = getModoBridgeConfig()
  if (!config) return { ok: false, error: 'bridge_not_configured', status: 503 }
  try {
    const response = await fetch(`${config.baseUrl}${MODO_INTERNAL_API_PREFIX}/pieces`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.serviceKey}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        professional_user_id: input.professionalUserId,
        topic: input.topic,
        brief: input.brief,
        status: 'draft',
        publishing: false,
      }),
      signal: AbortSignal.timeout(15_000),
    })
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) return { ok: false, error: 'bridge_unavailable', status: response.status }
    const pieceId = payload?.piece_id ?? payload?.id ?? null
    return { ok: true, pieceId: typeof pieceId === 'string' ? pieceId : null }
  } catch {
    return { ok: false, error: 'bridge_unavailable' }
  }
}
