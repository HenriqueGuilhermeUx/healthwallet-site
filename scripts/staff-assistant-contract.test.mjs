// Teste de contrato: portal → função Staff `mydatamed-assistant` (Maya).
//
// Auditoria 10/12, Q1: a função exige o header
// `x-mydatamed-professional-id` e devolve 400
// `mydatamed_professional_required` sem ele; o portal (PR #30) não o
// enviava — só `x-staff-source` + `x-staff-subject`, com `professionalId`
// no body, que a função ignora. Com as envs ligadas, todo chat daria 400
// e cairia silenciosamente para o modo local.
//
// Este teste implementa o contrato da função (verbatim de
// smart-bot-staff/netlify/functions/mydatamed-assistant.mts:296-300,
// 259-260 e 313-315) num servidor local e replays os headers que a rota
// do portal REALMENTE envia — extraídos de
// src/app/api/staff/assistant/route.ts — contra ele:
//
//   1. headers do código ANTIGO (baseline de regressão) → 400
//      `mydatamed_professional_required` (reproduz o bug);
//   2. headers do código ATUAL (extraídos da route.ts) → 200;
//   3. contexto com `professional.id` igual ao header → 200, e com id
//      divergente → 403 `mydatamed_professional_mismatch` (a inclusão do
//      id em src/lib/staff-context.ts é consistente com o header).
//
// Rode com: npm run test:staff-assistant

import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROUTE_SRC = readFileSync(path.join(ROOT, 'src/app/api/staff/assistant/route.ts'), 'utf8')
const CONTEXT_SRC = readFileSync(path.join(ROOT, 'src/lib/staff-context.ts'), 'utf8')
const MAYA_CARD_SRC = readFileSync(path.join(ROOT, 'src/components/MayaCard.tsx'), 'utf8')

const TEST_KEY = 'test-service-key'
const TEST_USER_ID = '00000000-0000-4000-8000-000000000001'

// Headers que o código ANTIGO (main, PR #30) enviava — baseline de
// regressão. Nada aqui foi inventado: é o bloco `headers` da route.ts
// antes do fix, com os mesmos valores.
const OLD_HEADERS = {
  authorization: `Bearer ${TEST_KEY}`,
  'content-type': 'application/json',
  accept: 'application/json',
  'x-staff-source': 'mydatamed',
  'x-staff-subject': TEST_USER_ID,
}

// ---------------------------------------------------------------------------
// Contrato da função Staff (mydatamed-assistant.mts), transcrito:
//   secret ausente → 503; Bearer divergente → 401 unauthorized;
//   header x-mydatamed-professional-id ausente → 400
//   mydatamed_professional_required;
//   context.professional.id presente e divergente do header → 403
//   mydatamed_professional_mismatch; senão → 200.
// ---------------------------------------------------------------------------
function staffContractServer() {
  return http.createServer((req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    const auth = req.headers.authorization || ''
    if (!auth.toLowerCase().startsWith('bearer ') || auth.slice(7).trim() !== TEST_KEY) {
      return send(401, { error: 'unauthorized' })
    }
    const professionalId = String(req.headers['x-mydatamed-professional-id'] || '').trim()
    if (!professionalId) return send(400, { error: 'mydatamed_professional_required' })

    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      let payload = {}
      try {
        payload = JSON.parse(raw || '{}')
      } catch {
        return send(400, { error: 'invalid_json' })
      }
      const contextProfessionalId = payload?.context?.professional?.id
      if (contextProfessionalId && String(contextProfessionalId) !== professionalId) {
        return send(403, { error: 'mydatamed_professional_mismatch' })
      }
      return send(200, { ok: true, response: 'ok', professionalId })
    })
  })
}

// Extrai o bloco `headers: { ... }` da chamada fetch da route.ts e
// resolve os valores para o usuário/chave de teste. Falha alto se o
// formato mudar — o teste deve ser atualizado junto com a rota, não
// ignorado.
function headersSentByRoute() {
  const block = ROUTE_SRC.match(/headers:\s*\{([\s\S]*?)\n\s*\},/)
  assert.ok(block, 'route.ts: bloco headers do fetch não encontrado')
  const headers = {}
  for (const line of block[1].split('\n')) {
    const m = line.match(/^\s*['"]?([a-z0-9-]+)['"]?\s*:\s*(.+?),\s*$/i)
    if (!m) continue
    const [, name, expr] = m
    if (expr.includes('serviceKey')) headers[name] = `Bearer ${TEST_KEY}`
    else if (expr.includes('user.id')) headers[name] = TEST_USER_ID
    else {
      const literal = expr.match(/^['"](.*)['"]$/)
      assert.ok(literal, `route.ts: valor de header não reconhecível: ${expr}`)
      headers[name] = literal[1]
    }
  }
  return headers
}

async function postAssistant(baseUrl, headers, context) {
  const res = await fetch(`${baseUrl}/.netlify/functions/mydatamed-assistant`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ message: 'resumo do dia', context, knowledge: '', professionalId: TEST_USER_ID }),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

test('contrato Staff: headers antigos (PR #30) dão 400 — reproduz o bug', async () => {
  const server = staffContractServer()
  await new Promise((resolve) => server.listen(0, resolve))
  try {
    const { status, body } = await postAssistant(
      `http://127.0.0.1:${server.address().port}`,
      OLD_HEADERS,
      { professional: { specialty: 'Clínica Geral' } },
    )
    assert.equal(status, 400)
    assert.equal(body.error, 'mydatamed_professional_required')
  } finally {
    server.close()
  }
})

test('contrato Staff: headers atuais da route.ts passam (200)', async () => {
  const headers = headersSentByRoute()
  assert.equal(
    headers['x-mydatamed-professional-id'],
    TEST_USER_ID,
    'route.ts deve enviar x-mydatamed-professional-id com o id do usuário logado',
  )
  const server = staffContractServer()
  await new Promise((resolve) => server.listen(0, resolve))
  try {
    const { status, body } = await postAssistant(
      `http://127.0.0.1:${server.address().port}`,
      headers,
      { professional: { id: TEST_USER_ID, specialty: 'Clínica Geral' } },
    )
    assert.equal(status, 200)
    assert.equal(body.professionalId, TEST_USER_ID)
  } finally {
    server.close()
  }
})

test('contexto: buildStaffContext inclui professional.id igual ao header', () => {
  assert.match(
    CONTEXT_SRC,
    /professional:\s*\{\s*id:\s*string;\s*specialty:\s*string \| null\s*\}/,
    'StaffContext.professional deve tipar id',
  )
  assert.match(
    CONTEXT_SRC,
    /professional:\s*\{\s*id:\s*userId,\s*specialty\s*\}/,
    'buildStaffContext deve devolver professional.id = userId',
  )
})

test('contrato Staff: context.professional.id divergente do header dá 403', async () => {
  const headers = headersSentByRoute()
  const server = staffContractServer()
  await new Promise((resolve) => server.listen(0, resolve))
  try {
    const { status, body } = await postAssistant(
      `http://127.0.0.1:${server.address().port}`,
      headers,
      { professional: { id: 'outro-profissional', specialty: 'Clínica Geral' } },
    )
    assert.equal(status, 403)
    assert.equal(body.error, 'mydatamed_professional_mismatch')
  } finally {
    server.close()
  }
})


test('UI: erro da assistente cai para modo local COM aviso visível (nunca silencioso)', () => {
  // Os dois códigos que disparam o fallback precisam de aviso próprio.
  assert.match(MAYA_CARD_SRC, /LOCAL_FALLBACK_NOTICES/)
  assert.match(MAYA_CARD_SRC, /assistant_not_configured:\s*\n?\s*'Assistente conversacional ainda não ligada — respondi em modo local/)
  assert.match(MAYA_CARD_SRC, /assistant_unavailable:\s*\n?\s*'Maya conversacional indisponível no momento — respondi em modo local/)
  // O aviso é setado no caminho do fallback, antes da resposta local.
  const noticeAt = MAYA_CARD_SRC.indexOf('setNotice(\n')
  assert.ok(
    MAYA_CARD_SRC.slice(noticeAt, noticeAt + 600).includes('LOCAL_FALLBACK_NOTICES'),
    'o setNotice do fallback deve usar LOCAL_FALLBACK_NOTICES',
  )
  const localAt = MAYA_CARD_SRC.indexOf('const local = answerLocally(message, ctx)')
  assert.ok(noticeAt > -1, 'MayaCard deve chamar setNotice(LOCAL_FALLBACK_NOTICES...) no fallback')
  assert.ok(localAt > noticeAt, 'o aviso deve ser setado antes de answerLocally')
  // E o aviso é renderizado na UI (não só guardado em estado).
  assert.match(MAYA_CARD_SRC, /\{notice \? \(/)
  assert.match(MAYA_CARD_SRC, /role="status"[^>]*>\{notice\}/)
})

// Teto diário da Maya (Staff, 30/12): o 429 precisa atravessar o proxy e
// virar aviso visível no card — sem isso o limite caía no erro genérico e
// o profissional não sabia que bateu no teto.
test('teto diário: rota repassa 429 assistant_daily_limit_reached com mensagem', () => {
  assert.match(ROUTE_SRC, /response\.status === 429/)
  assert.match(ROUTE_SRC, /assistant_daily_limit_reached/)
  assert.match(ROUTE_SRC, /retryAfterSeconds/)
  assert.match(ROUTE_SRC, /assistant_usage_store_unavailable/)
})

test('teto diário: card trata o limite no fallback local com aviso próprio', () => {
  assert.match(MAYA_CARD_SRC, /assistant_daily_limit_reached:\s*\n?\s*'Você atingiu o limite diário/)
  assert.match(MAYA_CARD_SRC, /payload\?\.error !== 'assistant_daily_limit_reached'/)
  assert.match(MAYA_CARD_SRC, /Respondi em modo local, só com a agenda/)
})
