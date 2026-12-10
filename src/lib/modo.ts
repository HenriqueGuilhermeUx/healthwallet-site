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
// só-proposta, mergeada no repo modo em 282dafc). Espelha o padrão
// nexoffice-marketing-routes: auth por service key + workspace, só rascunho,
// publishing: false — nada publica sem a aprovação do profissional, e a
// publicação direta no Instagram segue travada até o Meta App Review.
//
// CONTRATO REAL do bridge (validado no código mergeado —
// apps/api/src/routes/mydatamed-marketing-routes.ts e
// docs/MYDATAMED-MARKETING-BRIDGE-V1.md, repo modo @ 282dafc):
//   POST {base}{prefix}/content/drafts
//   headers: x-mydatamed-key: <MYDATAMED_SERVICE_KEY>
//            x-mydatamed-workspace-id: <id do profissional (user.id)>
//   body (ContentDraftInput, zod): {
//     brandName (min 2), niche, contentType, objective,
//     brief (min 10, max 2000), channel
//   }
//   → 201 { request: { id, ... }, governance: {...} }
//   O ID do rascunho está em request.id — NÃO em piece_id/id top-level.
//   Sem MYDATAMED_SERVICE_KEY no bridge: 503 bridge_not_configured.
//   Chave errada: 401. Sem workspace: 400 workspace_required.
//
// CORREÇÃO 10/12 (descasamento encontrado pelo Henrique, reproduzido
// offline, nada mexido em produção): a versão anterior deste arquivo chamava
// POST .../pieces com Authorization: Bearer e body { professional_user_id,
// topic, brief, status, publishing } e lia piece_id/id top-level — rota,
// auth, body e id que NÃO existem no bridge. Só trocar a rota não bastava:
// o ID também vinha do lugar errado.
// Sem MODO_INTERNAL_API_URL + MYDATAMED_SERVICE_KEY, o bridge não está
// configurado: a rota /api/modo/pieces responde 503 bridge_not_configured e
// a Maya volta a copiar o brief (comportamento do Nível 1).
// ---------------------------------------------------------------------------

/**
 * Vocabulário do bridge — espelha @modo/contracts (ContentUnitTypeSchema e
 * ContentObjectiveSchema). O portal é outro repo: não importar o pacote da
 * Modo aqui; manter estes enums sincronizados com o bridge quando ele mudar.
 */
export const MODO_CONTENT_TYPES = [
  'static_post',
  'story',
  'carousel',
  'short_video_script',
  'channel_adaptation',
] as const

export type ModoContentType = (typeof MODO_CONTENT_TYPES)[number]

export const MODO_OBJECTIVES = [
  'autoridade',
  'demanda',
  'relacionamento',
  'conversao',
  'educacao',
] as const

export type ModoObjective = (typeof MODO_OBJECTIVES)[number]

/** Nicho do bridge para o MyDataMed: clínica / profissional de saúde. */
export const MODO_MYDATAMED_NICHE = 'saude_estetica'

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

/**
 * Infere o formato da peça a partir do tema/brief do rascunho da Maya.
 * Default: 'static_post' (post único no feed) — o formato mais comum da
 * peça da semana. Só muda quando o tema pede outro formato explicitamente.
 */
export function inferModoContentType(topic: string, brief: string): ModoContentType {
  const text = normalizeText(`${topic} ${brief}`)
  if (text.includes('carrossel')) return 'carousel'
  if (text.includes('stor')) return 'story'
  if (text.includes('reels') || text.includes('video curto') || text.includes('roteiro de video')) return 'short_video_script'
  return 'static_post'
}

/**
 * Infere o objetivo da peça a partir do tema/brief.
 * Default: 'educacao' — o tema da semana do consultório é conteúdo
 * educativo na imensa maioria dos casos.
 */
export function inferModoObjective(topic: string, brief: string): ModoObjective {
  const text = normalizeText(`${topic} ${brief}`)
  if (
    text.includes('autoridade') ||
    text.includes('referencia') ||
    text.includes('especialista') ||
    text.includes('reconhecid')
  )
    return 'autoridade'
  if (
    text.includes('agend') ||
    text.includes('consulta') ||
    text.includes('vaga') ||
    text.includes('promocao') ||
    text.includes('oferta') ||
    text.includes('desconto') ||
    text.includes('novos pacientes')
  )
    return 'demanda'
  if (text.includes('relacionamento') || text.includes('comunidade') || text.includes('fideliz')) return 'relacionamento'
  if (text.includes('convers') || text.includes('venda') || text.includes('assinatura') || text.includes('plano'))
    return 'conversao'
  return 'educacao'
}

/**
 * Nome da marca no bridge (obrigatório, min 2 caracteres).
 * Prioridade: nome completo do profissional; sem ele, "Consultório de
 * <especialidade>"; sem nenhum dos dois, "Consultório MyDataMed".
 */
export function resolveModoBrandName(
  fullName: string | null | undefined,
  specialty: string | null | undefined,
): string {
  const name = String(fullName || '').trim()
  if (name.length >= 2) return name.slice(0, 120)
  const spec = String(specialty || '').trim()
  if (spec.length >= 2) return `Consultório de ${spec}`.slice(0, 120)
  return 'Consultório MyDataMed'
}

export type ModoPieceDraftInput = {
  /** Id do profissional (Supabase Auth). Mantido para rastreabilidade. */
  professionalUserId: string
  /** Id do workspace no bridge: o id do profissional. Um workspace por profissional. */
  workspaceId: string
  /** Nome da marca no bridge (ver resolveModoBrandName). */
  brandName: string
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

  // O bridge valida brief com min 10 e max 2000 (ContentDraftInput, zod).
  // A rota /api/modo/pieces já rejeita brief < 10; aqui só trava o teto.
  const brief = String(input.brief || '').trim().slice(0, 2000)

  try {
    const response = await fetch(`${config.baseUrl}${MODO_INTERNAL_API_PREFIX}/content/drafts`, {
      method: 'POST',
      headers: {
        'x-mydatamed-key': config.serviceKey,
        'x-mydatamed-workspace-id': input.workspaceId,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        brandName: String(input.brandName || '').trim().slice(0, 120),
        niche: MODO_MYDATAMED_NICHE,
        contentType: inferModoContentType(input.topic, input.brief),
        objective: inferModoObjective(input.topic, input.brief),
        brief,
        channel: 'Instagram',
      }),
      signal: AbortSignal.timeout(15_000),
    })

    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>

    if (!response.ok) return { ok: false, error: 'bridge_unavailable', status: response.status }

    // O ID do rascunho está em request.id (contrato real do bridge).
    // Fallback defensivo para id/piece_id top-level, caso o bridge mude o envelope.
    const request = (payload?.request ?? {}) as Record<string, unknown>
    const pieceId = request?.id ?? payload?.id ?? payload?.piece_id ?? null

    return { ok: true, pieceId: typeof pieceId === 'string' ? pieceId : null }
  } catch {
    return { ok: false, error: 'bridge_unavailable' }
  }
}
