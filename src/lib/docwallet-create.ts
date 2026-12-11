/**
 * Criacao DocWallet escondido no MyDataMed — handler server-side
 * (rodada 3, fecha o bloqueio da PR #33: faltava a rota de criacao).
 *
 * Regras duras:
 * - Flag OFF por padrao: sem DOCWALLET_HIDDEN_ENABLED=true responde 503
 *   imediato, sem sessao, sem banco, sem rede — comportamento atual
 *   (fallback service_login da PR #26) intacto.
 * - Profissional (workspace) e plano/limites vem SOMENTE da sessao
 *   autenticada resolvida no servidor (resolveSession). Campos do corpo
 *   como workspaceRef/workspace_ref/planCode/plan_code/workspace_limits/
 *   limits/professionalId/userId sao IGNORADOS (nunca lidos).
 * - workspace_ref = "mydatamed:<id interno do profissional>" (sem PII);
 *   workspace_limits sai da tabela do plano da sessao no cliente de
 *   servico (docwallet-service.ts), nunca do browser.
 * - externalRef do cliente e prefixado com o id do profissional p/ a
 *   Idempotency-Key ser unica por workspace (backend deduplica por conta).
 * - ICP exige PDF original (pdf_base64 com cabecalho %PDF-); texto so na
 *   eletronica. 402 service_quota do backend vira 402 com quota+mensagem.
 *
 * Handler puro/injetavel p/ teste sem Next/Supabase:
 * `node --test src/lib/docwallet-create.test.ts`. As rotas finas em
 * src/app/api/docwallet/{documents,signatures}/route.ts ligam a sessao real.
 */
import {
  createDocWalletDocument, createDocWalletSignature, docWalletHiddenEnabled,
  DOCWALLET_PLAN_LIMITS, DocWalletHiddenError,
  type CreateDocumentInput, type CreateSignatureInput, type DocWalletPlanCode,
} from "./docwallet-service.ts";

export type DocWalletSessionContext = {
  /** Id interno do profissional (professionals.id) — vira o workspace. */
  professionalId: string;
  /** auth user id da sessao (nunca enviado ao backend DocWallet). */
  userId: string;
  /** Plano resolvido no servidor (free/start/pro/clinic). */
  planCode: DocWalletPlanCode;
};

export type DocWalletCreateDeps = {
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  resolveSession: () => Promise<DocWalletSessionContext | null>;
  createDocument?: typeof createDocWalletDocument;
  createSignature?: typeof createDocWalletSignature;
};

const MAX_TITLE = 200;
const MAX_EXTERNAL_REF = 100;
const MAX_CONTENT_TEXT = 200_000;
/** ~25MB de PDF em base64 (teto do backend #41 e 413 acima de 25MB). */
const MAX_PDF_BASE64 = 35_000_000;
const MAX_PARTIES = 10;

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
function bad(error: string, message: string): Response {
  return json({ ok: false, error, message }, 400);
}
function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
function isPdfBase64(v: string): boolean {
  if (v.length > MAX_PDF_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(v)) return false;
  try {
    return Buffer.from(v.slice(0, 16), "base64").subarray(0, 5).toString("latin1") === "%PDF-";
  } catch { return false; }
}
function safeFilename(v: unknown, fallback: string): string {
  const base = (str(v) ?? fallback).split(/[\\/]/).pop()!.slice(0, 120);
  return base || fallback;
}

export async function handleDocWalletCreate(
  req: Request,
  kind: "document" | "signature",
  deps: DocWalletCreateDeps,
): Promise<Response> {
  const env = deps.env ?? process.env;
  if (!docWalletHiddenEnabled(env))
    return json({ ok: false, error: "disabled" }, 503);

  const session = await deps.resolveSession().catch(() => null);
  if (!session?.professionalId)
    return json({ ok: false, error: "unauthorized", message: "Faca login para continuar." }, 401);
  if (!(session.planCode in DOCWALLET_PLAN_LIMITS))
    return json({ ok: false, error: "plan_not_eligible", message: "Plano sem franquia de documentos." }, 403);

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body))
    return bad("invalid_json", "Corpo JSON invalido.");

  // Corpo traz SO o documento. Workspace/plano/limites: da sessao, acima.
  const clientRef = str(body.externalRef);
  if (!clientRef || clientRef.length > MAX_EXTERNAL_REF || !/^[A-Za-z0-9._:-]+$/.test(clientRef))
    return bad("invalid_input", "externalRef obrigatorio (ate 100 chars: letras, numeros, . _ : -).");
  const title = str(body.title);
  if (!title || title.length > MAX_TITLE)
    return bad("invalid_input", "title obrigatorio (ate 200 chars).");
  const contentText = typeof body.contentText === "string" && body.contentText.trim()
    ? body.contentText : undefined;
  const pdfBase64 = typeof body.pdfBase64 === "string" && body.pdfBase64
    ? body.pdfBase64 : undefined;
  if (Boolean(contentText) === Boolean(pdfBase64))
    return bad("invalid_input", "Informe exatamente um de contentText ou pdfBase64.");
  if (contentText && contentText.length > MAX_CONTENT_TEXT)
    return bad("invalid_input", "contentText longo demais.");
  if (pdfBase64 && !isPdfBase64(pdfBase64))
    return bad("invalid_input", "pdfBase64 invalido (esperado PDF original em base64, ate 25MB).");
  const filename = safeFilename(body.filename, pdfBase64 ? "documento.pdf" : "documento.txt");

  const base = {
    externalRef: `${session.professionalId}:${clientRef}`,
    title,
    workspaceRef: session.professionalId,
    planCode: session.planCode,
    contentText, pdfBase64, filename,
  };
  const opts = { env, fetchFn: deps.fetchFn };
  try {
    if (kind === "document") {
      const create = deps.createDocument ?? createDocWalletDocument;
      const document = await create(base as CreateDocumentInput, opts);
      return json({ ok: true, kind, planCode: session.planCode,
        limits: DOCWALLET_PLAN_LIMITS[session.planCode], document }, 201);
    }
    const signatureMode = body.signatureMode ?? "electronic";
    if (signatureMode !== "electronic" && signatureMode !== "icp")
      return bad("invalid_input", "signatureMode deve ser electronic ou icp.");
    if (signatureMode === "icp" && !pdfBase64)
      return bad("icp_requires_pdf",
        "Assinatura ICP-Brasil exige o PDF original (pdfBase64); texto so vai na eletronica.");
    if (!Array.isArray(body.parties) || body.parties.length < 1 || body.parties.length > MAX_PARTIES)
      return bad("invalid_input", `Informe de 1 a ${MAX_PARTIES} partes.`);
    const parties: CreateSignatureInput["parties"] = [];
    for (const p of body.parties as Array<Record<string, unknown>>) {
      const name = str(p?.name);
      if (!name || name.length > 120) return bad("invalid_input", "Cada parte precisa de name.");
      const email = str(p?.email);
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        return bad("invalid_input", "E-mail de parte invalido.");
      const phone = str(p?.phone);
      parties.push({ name, ...(email ? { email } : {}), ...(phone ? { phone: phone.slice(0, 32) } : {}) });
    }
    const create = deps.createSignature ?? createDocWalletSignature;
    const signature = await create(
      { ...base, parties, signatureMode } as CreateSignatureInput, opts);
    return json({ ok: true, kind, planCode: session.planCode,
      limits: DOCWALLET_PLAN_LIMITS[session.planCode], signature }, 201);
  } catch (e) {
    if (e instanceof DocWalletHiddenError) {
      if (e.code === "quota_exceeded")
        return json({ ok: false, error: e.code, message: e.message,
          quota: e.quota ?? null, limit: e.limit ?? null }, 402);
      if (e.code === "invalid_input") return bad(e.code, e.message);
      if (e.code === "disabled" || e.code === "not_configured")
        return json({ ok: false, error: e.code, message: e.message }, 503);
      if (e.code === "idempotency_conflict")
        return json({ ok: false, error: e.code, message: e.message }, 409);
      // upstream_auth/upstream_not_found_or_disabled/upstream: nao vaza detalhe.
      return json({ ok: false, error: "upstream",
        message: "Servico de documentos indisponivel no momento." }, 502);
    }
    return json({ ok: false, error: "upstream",
      message: "Servico de documentos indisponivel no momento." }, 502);
  }
}
