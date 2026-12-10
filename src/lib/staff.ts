// Staff/Maya — helpers do proxy do portal MyDataMed (Fase 1 do ecossistema).
// Espelha o padrão JÁ VIVO no app do paciente (repo healthwallet,
// netlify/functions/staff-capabilities.mjs e staff-session.mjs, commit b9ab13b9)
// e o contrato REAL do gateway staff-capabilities (repo smart-bot-staff v2.4.0):
// - O portal fala DIRETO com o gateway:
//   POST https://app.smartbots.club/.netlify/functions/staff-capabilities
//   (sem bridge nexa-personal-assistant — ela é específica da Nexa).
// - Headers: X-Staff-Source: mydatamed | X-Staff-Subject: <user id, máx 200>
//   | Authorization: Bearer <access token Supabase do usuário>.
// - O gateway valida a sessão chamando GET <STAFF_HEALTHWALLET_SESSION_URL>
//   (default https://mydatamed.com/api/staff/session) com o Bearer, esperando
//   { valid: true, userId === subjectId }. Por isso /api/staff/session existe.
// - Body: { capability: 'web.appointment.search', message (máx 12000 chars),
//   consent: boolean }. Sem consent o gateway responde needs_confirmation /
//   external_web_search_consent — o proxy NÃO bloqueia, repassa e a UI pede
//   o consentimento e rechama com consent: true.
// - Nenhum dado clínico é enviado ao Staff. "Maya" é só a marca de superfície;
//   o motor é o Staff, sem allowlist nem scopes no proxy.
// A única capability aceita é 'web.appointment.search'.

export const STAFF_CAPABILITY_APPOINTMENT_SEARCH = 'web.appointment.search'

export const STAFF_CAPABILITIES_DEFAULT_URL =
  'https://app.smartbots.club/.netlify/functions/staff-capabilities'

export const STAFF_SOURCE = 'mydatamed'

type StaffUser = { id: string; email?: string | null }

function env(name: string): string {
  return String(process.env[name] || '').trim()
}

export function bearerToken(req: Request): string {
  const raw = String(req.headers.get('authorization') || '')
  const match = raw.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || ''
}

/** Valida o Bearer token no Supabase Auth e devolve o usuário, ou null. */
export async function validateStaffSession(req: Request): Promise<StaffUser | null> {
  const accessToken = bearerToken(req)
  if (!accessToken) return null

  const supabaseUrl = env('NEXT_PUBLIC_SUPABASE_URL')
  const publicKey = env('NEXT_PUBLIC_SUPABASE_ANON_KEY')
  if (!supabaseUrl || !publicKey) {
    throw Object.assign(new Error('Supabase env vars missing'), {
      status: 503,
      code: 'not_configured',
    })
  }

  const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
    headers: {
      apikey: publicKey,
      authorization: `Bearer ${accessToken}`,
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(8_000),
  })
  if (!response.ok) return null

  const user = (await response.json().catch(() => ({}))) as StaffUser
  return user?.id ? user : null
}

export function staffJson(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store' },
  })
}
