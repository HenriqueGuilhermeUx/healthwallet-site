/**
 * Testes do cliente Modo (src/lib/modo.ts) contra o contrato REAL do bridge
 * (repo modo @ 282dafc, PR #204 mergeada).
 *
 * Roda sem dependências externas e sem rede: `node --test src/lib/modo.test.ts`
 * (Node 22+ com type stripping). O fetch é mockado; nenhum rascunho real é
 * criado e nada é publicado.
 *
 * O que estes testes provam:
 * - a rota chamada é POST .../content/drafts (não .../pieces);
 * - a auth é x-mydatamed-key + x-mydatamed-workspace-id (sem Bearer);
 * - o body é ContentDraftInput (sem professional_user_id/topic/status/publishing);
 * - o id do rascunho é lido de { request: { id } } — o código antigo lia
 *   piece_id/id top-level e voltava null mesmo com o rascunho criado;
 * - sem envs, o fallback 503 bridge_not_configured é preservado.
 */
import { afterEach, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  createModoPieceDraft,
  inferModoContentType,
  inferModoObjective,
  resolveModoBrandName,
} from './modo.js'

const BASE_URL = 'https://modo-api.example'
const SERVICE_KEY = 'test-service-key'
const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001'

type CapturedRequest = {
  url: string
  method: string
  headers: Record<string, string>
  body: Record<string, unknown>
}

function installFetchMock(status: number, payload: unknown): { calls: CapturedRequest[] } {
  const calls: CapturedRequest[] = []
  const mock = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const headers = new Headers(init?.headers)
    calls.push({
      url: String(input),
      method: init?.method || 'GET',
      headers: Object.fromEntries(headers.entries()),
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
    })
    return new Response(JSON.stringify(payload), { status })
  }
  globalThis.fetch = mock as typeof fetch
  return { calls }
}

const ORIGINAL_FETCH = globalThis.fetch
const ORIGINAL_API_URL = process.env.MODO_INTERNAL_API_URL
const ORIGINAL_SERVICE_KEY = process.env.MYDATAMED_SERVICE_KEY

function restoreEnv(key: string, value: string | undefined): void {
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

beforeEach(() => {
  process.env.MODO_INTERNAL_API_URL = BASE_URL
  process.env.MYDATAMED_SERVICE_KEY = SERVICE_KEY
})

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH
  restoreEnv('MODO_INTERNAL_API_URL', ORIGINAL_API_URL)
  restoreEnv('MYDATAMED_SERVICE_KEY', ORIGINAL_SERVICE_KEY)
})

const DRAFT_INPUT = {
  professionalUserId: WORKSPACE_ID,
  workspaceId: WORKSPACE_ID,
  brandName: 'Dra. Gabriela Pirondi',
  topic: 'Cardiologia — tema da semana',
  brief: 'Post educativo sobre prevenção cardiovascular.',
}

describe('createModoPieceDraft — contrato real do bridge', () => {
  it('usa POST .../content/drafts, headers x-mydatamed-* e body ContentDraftInput, e lê o id de request.id', async () => {
    // Resposta EXATA que o bridge devolve (201): o id está em request.id e
    // NÃO existe piece_id/id top-level. O código antigo lia o lugar errado e
    // voltava pieceId null mesmo com o rascunho criado — é o bug que o
    // Henrique reproduziu offline.
    const draftId = '11111111-2222-3333-4444-555555555555'
    const bridgeResponse = {
      request: {
        id: draftId,
        organizationId: 'mydatamed-00000000-0000-0000-0000-000000000001',
        brandId: 'brand-1',
        contentType: 'static_post',
        objective: 'educacao',
        brief: 'Post educativo sobre prevenção cardiovascular.',
        channel: 'Instagram',
        status: 'queued',
      },
      governance: {
        workspaceScoped: true,
        billingMode: 'mydatamed_entitlement',
        modoCreditsCharged: 0,
        publishing: false,
        externalPublication: false,
      },
    }
    const { calls } = installFetchMock(201, bridgeResponse)

    const result = await createModoPieceDraft(DRAFT_INPUT)

    assert.deepEqual(result, { ok: true, pieceId: draftId })
    assert.equal(calls.length, 1)
    const req = calls[0]
    assert.equal(req.url, `${BASE_URL}/api/v1/internal/mydatamed/marketing/v1/content/drafts`)
    assert.equal(req.method, 'POST')
    assert.equal(req.headers['x-mydatamed-key'], SERVICE_KEY)
    assert.equal(req.headers['x-mydatamed-workspace-id'], WORKSPACE_ID)
    assert.equal(req.headers['authorization'], undefined)
    assert.deepEqual(req.body, {
      brandName: 'Dra. Gabriela Pirondi',
      niche: 'saude_estetica',
      contentType: 'static_post',
      objective: 'educacao',
      brief: 'Post educativo sobre prevenção cardiovascular.',
      channel: 'Instagram',
    })
    assert.equal('professional_user_id' in req.body, false)
    assert.equal('topic' in req.body, false)
    assert.equal('status' in req.body, false)
    assert.equal('publishing' in req.body, false)
  })

  it('resposta sem request.id → ok com pieceId null (não finge falha)', async () => {
    installFetchMock(201, { request: { status: 'queued' }, governance: {} })
    const result = await createModoPieceDraft(DRAFT_INPUT)
    assert.deepEqual(result, { ok: true, pieceId: null })
  })

  it('bridge responde 401 → bridge_unavailable com o status', async () => {
    installFetchMock(401, { error: 'unauthorized' })
    const result = await createModoPieceDraft(DRAFT_INPUT)
    assert.deepEqual(result, { ok: false, error: 'bridge_unavailable', status: 401 })
  })

  it('sem envs → 503 bridge_not_configured e o fetch nem é chamado (fallback preservado)', async () => {
    delete process.env.MODO_INTERNAL_API_URL
    delete process.env.MYDATAMED_SERVICE_KEY
    const { calls } = installFetchMock(201, {})
    const result = await createModoPieceDraft(DRAFT_INPUT)
    assert.deepEqual(result, { ok: false, error: 'bridge_not_configured', status: 503 })
    assert.equal(calls.length, 0)
  })

  it('brief acima de 2000 caracteres é cortado no teto do bridge', async () => {
    const { calls } = installFetchMock(201, { request: { id: 'x' }, governance: {} })
    const result = await createModoPieceDraft({ ...DRAFT_INPUT, brief: 'a'.repeat(2500) })
    assert.deepEqual(result, { ok: true, pieceId: 'x' })
    assert.equal(String(calls[0].body['brief']).length, 2000)
  })
})

describe('inferência de formato e objetivo a partir do tema', () => {
  it('infere o formato', () => {
    assert.equal(inferModoContentType('Dicas — carrossel', ''), 'carousel')
    assert.equal(inferModoContentType('Novidade nos stories', ''), 'story')
    assert.equal(inferModoContentType('Roteiro de vídeo curto', ''), 'short_video_script')
    assert.equal(inferModoContentType('Cardiologia — tema da semana', ''), 'static_post')
  })

  it('infere o objetivo', () => {
    assert.equal(inferModoObjective('Agende sua consulta', ''), 'demanda')
    assert.equal(inferModoObjective('Promoção de check-up', ''), 'demanda')
    assert.equal(inferModoObjective('Autoridade em cardiologia', ''), 'autoridade')
    assert.equal(inferModoObjective('Cardiologia — tema da semana', ''), 'educacao')
  })
})

describe('resolveModoBrandName', () => {
  it('usa o nome do profissional, a especialidade e o fallback', () => {
    assert.equal(resolveModoBrandName('Dra. Gabriela Pirondi', 'Cardiologia'), 'Dra. Gabriela Pirondi')
    assert.equal(resolveModoBrandName(null, 'Cardiologia'), 'Consultório de Cardiologia')
    assert.equal(resolveModoBrandName(null, null), 'Consultório MyDataMed')
    assert.equal(resolveModoBrandName('  ', null), 'Consultório MyDataMed')
  })
})
