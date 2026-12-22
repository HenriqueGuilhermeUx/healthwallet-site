// Normalização das URLs da Woovi (antiga OpenPix) lidas de env.
//
// A API atual vive em https://api.woovi.com/api/v1 (sandbox:
// https://api.woovi-sandbox.com/api/v1). Configurações antigas ainda podem
// trazer o domínio openpix (api.openpix.com.br) e/ou o caminho legado
// /api/openpix/v1. Normalizar na leitura evita que uma env velha no painel
// quebre a cobrança sem precisar tocar na env de produção.
//
// Regras:
// - domínio openpix -> woovi (api.openpix.com.br -> api.woovi.com);
// - sandbox é preservado (openpix-sandbox/woovi-sandbox -> woovi-sandbox,
//   nunca vira produção);
// - caminho /api/openpix/v1 -> /api/v1;
// - hosts que não são woovi/openpix (ex.: proxy próprio) não têm o host
//   reescrito, só o caminho legado é corrigido;
// - caminho legítimo /openpix/... (ex.: imagem de QR code) não é tocado.

export const WOOVI_API_BASE_URL = 'https://api.woovi.com/api/v1'
export const WOOVI_CHARGE_URL = 'https://api.woovi.com/api/v1/charge'

function normalizeWooviHost(hostname: string): string {
  const host = hostname.toLowerCase()
  if (!host.includes('openpix') && !host.includes('woovi')) return hostname

  const sandbox = host.includes('sandbox')
  const normalized = host
    .replace('openpix-sandbox', 'woovi-sandbox')
    .replace('openpix', 'woovi')
    // api.woovi.com.br / api.woovi-sandbox.com.br -> domínio atual sem .br
    .replace(/^(api\.woovi(?:-sandbox)?)\.com\.br$/, '$1.com')

  // Defesa: se era sandbox, continua sandbox.
  if (sandbox && !normalized.includes('sandbox')) {
    return normalized.replace('woovi', 'woovi-sandbox')
  }
  return normalized
}

function normalizeWooviPath(pathname: string): string {
  return pathname.replace(/\/api\/openpix\/v1(?=\/|$)/, '/api/v1')
}

export function normalizeWooviUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim()
  if (!trimmed) return trimmed

  try {
    const url = new URL(trimmed)
    url.hostname = normalizeWooviHost(url.hostname)
    url.pathname = normalizeWooviPath(url.pathname).replace(/\/+$/, '') || '/'
    return url.toString().replace(/\/$/, '')
  } catch {
    // Env malformada: corrige só o trecho legado conhecido e devolve como
    // veio, para o erro de fetch continuar apontando para a config real.
    return trimmed.replace(/\/api\/openpix\/v1(?=\/|$)/, '/api/v1').replace(/\/+$/, '')
  }
}

/**
 * Base da API (sem o recurso): aceita env antiga com domínio openpix,
 * caminho /api/openpix/v1, só o host, ou até a URL completa de /charge.
 */
export function normalizeWooviApiBaseUrl(rawUrl?: string | null): string {
  const normalized = normalizeWooviUrl(rawUrl || WOOVI_API_BASE_URL)
  try {
    const url = new URL(normalized)
    if (url.pathname === '/' || url.pathname === '') {
      url.pathname = '/api/v1'
    } else if (url.pathname.endsWith('/charge')) {
      url.pathname = url.pathname.slice(0, -'/charge'.length) || '/api/v1'
    }
    return url.toString().replace(/\/$/, '')
  } catch {
    return normalized
  }
}

/**
 * URL completa de criação de cobrança: aceita env antiga com domínio
 * openpix, caminho /api/openpix/v1/charge, ou só a base /api/v1.
 */
export function normalizeWooviChargeUrl(rawUrl?: string | null): string {
  const normalized = normalizeWooviUrl(rawUrl || WOOVI_CHARGE_URL)
  try {
    const url = new URL(normalized)
    if (url.pathname === '/' || url.pathname === '') {
      url.pathname = '/api/v1/charge'
    } else if (url.pathname.endsWith('/api/v1')) {
      url.pathname = `${url.pathname}/charge`
    }
    return url.toString().replace(/\/$/, '')
  } catch {
    return normalized
  }
}
