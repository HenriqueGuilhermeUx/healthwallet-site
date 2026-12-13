/**
 * Cliente DocWallet — backend em https://docwallet-backend.onrender.com
 * (repo HenriqueGuilhermeUx/docwallet-backend, Flask; frontend em docwallet @ aefc1ce)
 *
 * Endpoints usados (verificados no código do backend em 08/12/2026):
 *   POST /api/auth/login                 { email, password } -> { success, session|token, user }
 *   POST /api/signatures/request         Bearer session; { title, contract_content, parties } -> { request }
 *   GET  /api/signatures/:id             Bearer session -> { request }
 *   GET  /api/signatures/:id/evidence    Bearer session -> { evidence, contract_content }
 *   POST /api/signatures/:id/cancel      Bearer session -> { request }
 *   GET  /api/icp-signature/config       público -> { enabled, configured, provider, mode }
 *   GET  /api/health                     público -> { status: 'online', database, ... }
 *
 * A assinatura DocWallet é ELETRÔNICA com trilha de evidências (CPF, OTP por
 * e-mail, desenho, geolocalização, device fingerprint, IP). NÃO é qualificada
 * ICP-Brasil salvo quando o provider ICP estiver habilitado. O ICP via
 * Lacuna está habilitado em produção e, desde o backend #41, assina os
 * bytes ORIGINAIS do PDF enviado (PAdES) quando o pedido nasce em
 * /api/signatures/request-pdf — o texto regenerado só existe no fluxo
 * antigo /api/signatures/request (fallback explícito text_fallback).
 * Receitas de controlados (Portaria 344/98) continuam no ClickSign por
 * falta de integração SNCR: ver send-docwallet/route.ts.
 *
 * Autenticação — dois modos (DOCWALLET_AUTH_MODE):
 *   service_login (padrão, funciona hoje): conta de serviço DocWallet; o
 *     servidor faz login com e-mail/senha e guarda a sessão em memória
 *     (JWT de 168h no backend; renovamos após 150h ou num 401).
 *     ATENÇÃO: a franquia de assinaturas do plano dessa conta é consumida
 *     (dw_plans.consume(user_id, 'signatures') no backend). A conta precisa
 *     estar num plano com franquia (Pro 10 / Equipe 40) ou o backend recusa.
 *   bridge (recomendado, PENDENTE no backend): POST /api/bridge/mydatamed
 *     com a service key (mesmo padrão do bridge NexOffice em
 *     dw_nexoffice_signature_modes.py: header X-<Produto>-Key ou Bearer).
 *     O endpoint ainda NÃO existe no docwallet-backend — o modo bridge
 *     falha com erro explícito até ele ser criado (ver docs, §5).
 *
 * Env vars (server-only, NUNCA expor com NEXT_PUBLIC_):
 *   DOCWALLET_API_URL          — default https://docwallet-backend.onrender.com
 *   DOCWALLET_PUBLIC_URL       — default https://docwallet.netlify.app (links /sign/<code>)
 *   DOCWALLET_AUTH_MODE        — 'service_login' | 'bridge' (default service_login)
 *   DOCWALLET_SERVICE_EMAIL    — e-mail da conta de serviço (modo service_login)
 *   DOCWALLET_SERVICE_PASSWORD — senha da conta de serviço (modo service_login)
 *   DOCWALLET_BRIDGE_SECRET    — service key do bridge MyDataMed (modo bridge)
 *   DOCWALLET_TIMEOUT_MS       — default 15000
 */

export class DocwalletError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: unknown,
  ) {
    super(message);
    this.name = 'DocwalletError';
  }
}

export type DocwalletPartyInput = {
  name: string;
  email?: string;
  phone?: string;
};

export type DocwalletParty = {
  id: string;
  name: string;
  email?: string;
  phone?: string | null;
  code: string;
  url: string;
  status: string;
  signed_at?: string | null;
  signed_name?: string | null;
  signed_email?: string | null;
  evidence_level?: string | null;
};

export type DocwalletSignatureRequest = {
  id: string;
  title: string;
  content_hash: string;
  final_hash?: string | null;
  status: string;
  created_at: string;
  completed_at?: string | null;
  total_parties?: number;
  signed_count?: number;
  pending_count?: number;
  progress_percent?: number;
  parties: DocwalletParty[];
};

export type DocwalletEvidence = {
  provider: string;
  evidence_version: string;
  generated_at: string;
  signature_request: Record<string, unknown>;
  parties: Record<string, unknown>[];
  events: Record<string, unknown>[];
};

export type DocwalletIcpConfig = {
  success: boolean;
  enabled: boolean;
  configured: boolean;
  provider: string;
  mode: string;
  publicUrl: string;
  supports: Record<string, boolean>;
  statusMessage: string;
  safeLabel: string;
};

function getConfig() {
  const apiUrl = (process.env.DOCWALLET_API_URL || 'https://docwallet-backend.onrender.com').replace(/\/$/, '');
  const publicUrl = (process.env.DOCWALLET_PUBLIC_URL || 'https://docwallet.netlify.app').replace(/\/$/, '');
  const authMode = (process.env.DOCWALLET_AUTH_MODE || 'service_login') as 'service_login' | 'bridge';
  const timeoutMs = Number(process.env.DOCWALLET_TIMEOUT_MS || 15000);
  return { apiUrl, publicUrl, authMode, timeoutMs };
}

/** URL pública que o médico abre para assinar: https://docwallet.netlify.app/sign/<code> */
export function buildDocwalletSignUrl(code: string): string {
  const { publicUrl } = getConfig();
  return `${publicUrl}/sign/${encodeURIComponent(code)}`;
}

// ---------------------------------------------------------------------------
// Sessão (modo service_login): login + cache em memória + retry 1x num 401.
// ---------------------------------------------------------------------------

let cachedSession: { token: string; obtainedAt: number } | null = null;
// Backend: JWT_EXPIRES_HOURS=168. Renovamos bem antes (150h) para não cair no meio do uso.
const SESSION_MAX_AGE_MS = 150 * 60 * 60 * 1000;

async function loginServiceAccount(): Promise<string> {
  const email = (process.env.DOCWALLET_SERVICE_EMAIL || '').trim();
  const password = process.env.DOCWALLET_SERVICE_PASSWORD || '';
  if (!email || !password) {
    throw new Error(
      'DocWallet não configurado: defina DOCWALLET_SERVICE_EMAIL e DOCWALLET_SERVICE_PASSWORD ' +
        '(conta de serviço) ou mude DOCWALLET_AUTH_MODE=bridge e configure DOCWALLET_BRIDGE_SECRET.',
    );
  }
  const { apiUrl, timeoutMs } = getConfig();
  const res = await fetchWithTimeout(`${apiUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  }, timeoutMs);
  const data = await parseBody(res);
  if (!res.ok || data?.success === false || !(data?.session || data?.token)) {
    throw new DocwalletError(
      `DocWallet login falhou (${res.status}): ${(data as { error?: string })?.error || 'sem sessão válida'}`,
      res.status,
      data,
    );
  }
  const token = (data.session || data.token) as string;
  cachedSession = { token, obtainedAt: Date.now() };
  return token;
}

async function loginViaBridge(): Promise<string> {
  // Contrato PROPOSTO (ainda não existe no docwallet-backend — ver docs §5).
  // Espelha dw_bridge.py (POST /api/bridge/nexa -> { success, user, token }).
  const secret = (process.env.DOCWALLET_BRIDGE_SECRET || '').trim();
  if (!secret) {
    throw new Error(
      'DocWallet bridge não configurado: defina DOCWALLET_BRIDGE_SECRET. ' +
        'O endpoint POST /api/bridge/mydatamed ainda precisa ser criado no docwallet-backend.',
    );
  }
  const { apiUrl, timeoutMs } = getConfig();
  const res = await fetchWithTimeout(`${apiUrl}/api/bridge/mydatamed`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-MyDataMed-Key': secret,
    },
    body: JSON.stringify({ service: 'mydatamed' }),
  }, timeoutMs);
  const data = await parseBody(res);
  if (res.status === 404) {
    throw new Error(
      'DocWallet bridge indisponível (404 em /api/bridge/mydatamed): o endpoint ainda não ' +
        'existe no docwallet-backend. Use DOCWALLET_AUTH_MODE=service_login até ele ser criado.',
    );
  }
  if (!res.ok || data?.success === false || !(data?.token || data?.session)) {
    throw new DocwalletError(
      `DocWallet bridge falhou (${res.status}): ${(data as { error?: string })?.error || 'sem sessão válida'}`,
      res.status,
      data,
    );
  }
  const token = (data.token || data.session) as string;
  cachedSession = { token, obtainedAt: Date.now() };
  return token;
}

async function getSessionToken(forceRefresh = false): Promise<string> {
  const { authMode } = getConfig();
  if (!forceRefresh && cachedSession && Date.now() - cachedSession.obtainedAt < SESSION_MAX_AGE_MS) {
    return cachedSession.token;
  }
  return authMode === 'bridge' ? loginViaBridge() : loginServiceAccount();
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseBody(res: Response): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { raw: text };
  }
}

async function docwalletFetch<T>(
  endpoint: string,
  method: 'GET' | 'POST' = 'POST',
  body?: unknown,
  opts: { auth?: boolean; retryOn401?: boolean } = {},
): Promise<T> {
  const { apiUrl, timeoutMs } = getConfig();
  const useAuth = opts.auth ?? true;
  const doCall = async (token?: string): Promise<Response> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (useAuth && token) headers.Authorization = `Bearer ${token}`;
    return fetchWithTimeout(`${apiUrl}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    }, timeoutMs);
  };

  let token: string | undefined;
  if (useAuth) token = await getSessionToken();
  let res = await doCall(token);
  // Sessão expirada no backend: renova 1x e tenta de novo.
  if (useAuth && res.status === 401 && (opts.retryOn401 ?? true)) {
    token = await getSessionToken(true);
    res = await doCall(token);
  }
  const data = await parseBody(res);
  if (!res.ok || (data && data.success === false)) {
    throw new DocwalletError(
      `DocWallet ${method} ${endpoint} falhou (${res.status}): ${(data as { error?: string } | null)?.error || 'erro'}`,
      res.status,
      data,
    );
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// API pública do cliente
// ---------------------------------------------------------------------------

export async function checkDocwalletHealth(): Promise<{
  status: string;
  database?: string;
  version?: string;
}> {
  const data = await docwalletFetch<{ status: string; database?: string; version?: string }>(
    '/api/health',
    'GET',
    undefined,
    { auth: false },
  );
  return data;
}

export async function getDocwalletIcpConfig(): Promise<DocwalletIcpConfig> {
  return docwalletFetch<DocwalletIcpConfig>('/api/icp-signature/config', 'GET', undefined, { auth: false });
}

export async function createDocwalletSignatureRequest(input: {
  title: string;
  contractContent: string;
  parties: DocwalletPartyInput[];
}): Promise<DocwalletSignatureRequest> {
  if (!input.contractContent?.trim()) throw new Error('contract_content é obrigatório.');
  if (!input.parties || input.parties.length < 1) throw new Error('Informe ao menos uma parte.');
  const data = await docwalletFetch<{ request: DocwalletSignatureRequest }>(
    '/api/signatures/request',
    'POST',
    {
      title: input.title,
      contract_content: input.contractContent,
      parties: input.parties,
    },
  );
  if (!data.request) throw new DocwalletError('DocWallet não devolveu o request.', 502, data);
  return data.request;
}

export async function getDocwalletSignatureRequest(requestId: string): Promise<DocwalletSignatureRequest> {
  const data = await docwalletFetch<{ request: DocwalletSignatureRequest }>(
    `/api/signatures/${encodeURIComponent(requestId)}`,
    'GET',
  );
  if (!data.request) throw new DocwalletError('DocWallet não devolveu o request.', 502, data);
  return data.request;
}

export async function getDocwalletSignatureEvidence(requestId: string): Promise<{
  evidence: DocwalletEvidence;
  contract_content: string;
}> {
  const data = await docwalletFetch<{ evidence: DocwalletEvidence; contract_content: string }>(
    `/api/signatures/${encodeURIComponent(requestId)}/evidence`,
    'GET',
  );
  if (!data.evidence) throw new DocwalletError('DocWallet não devolveu o evidence.', 502, data);
  return { evidence: data.evidence, contract_content: data.contract_content || '' };
}

export async function cancelDocwalletSignatureRequest(requestId: string): Promise<DocwalletSignatureRequest> {
  const data = await docwalletFetch<{ request: DocwalletSignatureRequest }>(
    `/api/signatures/${encodeURIComponent(requestId)}/cancel`,
    'POST',
    {},
  );
  return data.request;
}

/**
 * Cria pedido de assinatura sobre o PDF REAL formatado (bytes originais).
 *
 * O backend guarda o arquivo + SHA-256 (dw_signature_source_documents) e:
 *  - eletrônica: o aceite vale sobre o hash do PDF; o final é o original
 *    + página de evidências (document-real.pdf);
 *  - ICP-Brasil/Lacuna: a sessão PAdES assina esses bytes, nunca um PDF
 *    de texto regenerado; se o arquivo sumir/hash divergir, falha.
 * É o caminho da receita: o documento assinado é o mesmo PDF que o
 * paciente vê (renderReceitaPdf), não uma representação em texto.
 */
export async function createDocwalletPdfSignatureRequest(input: {
  title: string;
  pdf: Buffer | Uint8Array;
  filename: string;
  parties: DocwalletPartyInput[];
}): Promise<DocwalletSignatureRequest & { source?: { kind: string; filename: string; sha256: string; sizeBytes: number } }> {
  if (!input.pdf || input.pdf.length === 0) throw new Error('PDF da receita é obrigatório.');
  const head = Buffer.from(input.pdf.subarray(0, 1024)).toString('latin1').trimStart();
  if (!head.startsWith('%PDF-')) throw new Error('Arquivo da receita não é um PDF válido.');
  if (!input.parties || input.parties.length < 1) throw new Error('Informe ao menos uma parte.');

  const { apiUrl, timeoutMs } = getConfig();
  const doCall = async (token: string): Promise<Response> => {
    const form = new FormData();
    form.set('title', input.title);
    form.set('parties', JSON.stringify(input.parties));
    form.set('file', new Blob([Buffer.from(input.pdf)], { type: 'application/pdf' }), input.filename);
    return fetchWithTimeout(`${apiUrl}/api/signatures/request-pdf`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }, timeoutMs);
  };

  let token = await getSessionToken();
  let res = await doCall(token);
  if (res.status === 401) {
    token = await getSessionToken(true);
    res = await doCall(token);
  }
  const data = await parseBody(res) as { request?: DocwalletSignatureRequest & { source?: { kind: string; filename: string; sha256: string; sizeBytes: number } }; error?: string; success?: boolean } | null;
  if (!res.ok || !data?.request) {
    throw new DocwalletError(
      `DocWallet POST /api/signatures/request-pdf falhou (${res.status}): ${data?.error || 'erro'}`,
      res.status,
      data,
    );
  }
  return data.request;
}

/**
 * PDF final do pedido criado a partir de PDF real: original intacto +
 * página de evidências (fluxo eletrônico). Devolve null quando o pedido
 * não tem PDF original (fluxo de texto antigo) ou ainda não concluiu.
 */
export async function downloadDocwalletRealSignedPdf(requestId: string): Promise<Buffer | null> {
  const { apiUrl, timeoutMs } = getConfig();
  const doCall = async (token: string): Promise<Response> => fetchWithTimeout(
    `${apiUrl}/api/signatures/${encodeURIComponent(requestId)}/document-real.pdf`,
    { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
    timeoutMs,
  );
  let token = await getSessionToken();
  let res = await doCall(token);
  if (res.status === 401) {
    token = await getSessionToken(true);
    res = await doCall(token);
  }
  if (res.status === 404 || res.status === 409) return null;
  if (!res.ok) {
    const data = await parseBody(res);
    throw new DocwalletError(
      `DocWallet GET document-real.pdf falhou (${res.status}): ${(data as { error?: string } | null)?.error || 'erro'}`,
      res.status,
      data,
    );
  }
  return Buffer.from(await res.arrayBuffer());
}
