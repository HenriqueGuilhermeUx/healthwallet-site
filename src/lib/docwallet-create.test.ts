/**
 * Testes da rota de criacao DocWallet escondido (PR #33 rodada 3).
 * Sem rede/Next/Supabase: sessao e fetch injetados.
 * `node --test src/lib/docwallet-create.test.ts`
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { handleDocWalletCreate, type DocWalletSessionContext } from "./docwallet-create.ts";

const env = { DOCWALLET_HIDDEN_ENABLED: "true", DOCWALLET_BASE_URL: "https://dw.example", DOCWALLET_API_KEY: "dwsk_abc.segredo" };
const session: DocWalletSessionContext = { professionalId: "prof-42", userId: "user-42", planCode: "start" };
const pdfBase64 = Buffer.from("%PDF-1.7 conteudo").toString("base64");

function req(body: unknown): Request {
  return new Request("https://portal.example/api/docwallet/signatures", {
    method: "POST", headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
const sigBody = { externalRef: "rx-1", title: "Receita", contentText: "texto",
  parties: [{ name: "Dra. Exemplo", email: "dra@example.com" }], signatureMode: "electronic" };

describe("DocWallet criacao server-side (sessao/plano)", () => {
  it("flag off: 503 sem resolver sessao e sem rede", async () => {
    let sessionCalled = false, fetchCalled = false;
    const res = await handleDocWalletCreate(req(sigBody), "signature", {
      env: {},
      resolveSession: async () => { sessionCalled = true; return session; },
      fetchFn: (async () => { fetchCalled = true; }) as any,
    });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, "disabled");
    assert.equal(sessionCalled, false); assert.equal(fetchCalled, false);
  });

  it("sem sessao (flag on): 401 sem rede", async () => {
    let fetchCalled = false;
    const res = await handleDocWalletCreate(req(sigBody), "signature", {
      env, resolveSession: async () => null,
      fetchFn: (async () => { fetchCalled = true; }) as any,
    });
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, "unauthorized");
    assert.equal(fetchCalled, false);
  });

  it("sucesso mock: workspace/plano/limites da sessao, corpo malicioso ignorado", async () => {
    let seen: any = null;
    const malicious = { ...sigBody,
      workspaceRef: "prof-invasor", workspace_ref: "mydatamed:prof-invasor",
      planCode: "clinic", plan_code: "clinic",
      workspace_limits: { documents: 999999, electronic_signatures: 999999, icp_signatures: 999999 },
      limits: { documents: 999999 }, professionalId: "prof-invasor", userId: "user-invasor" };
    const res = await handleDocWalletCreate(req(malicious), "signature", {
      env, resolveSession: async () => session,
      fetchFn: (async (url: string, init: any) => {
        seen = { url, init };
        return new Response(JSON.stringify({ success: true, signature: { id: "s1",
          status: "pending", mode: "electronic", source: null, parties: [] } }), { status: 201 });
      }) as any,
    });
    assert.equal(res.status, 201);
    const out = await res.json();
    assert.equal(out.signature.signatureId, "s1"); assert.equal(out.planCode, "start");
    assert.equal(seen.url, "https://dw.example/api/service/v1/signatures");
    const payload = JSON.parse(seen.init.body);
    assert.equal(payload.workspace_ref, "mydatamed:prof-42");
    assert.deepEqual(payload.workspace_limits,
      { documents: 100, electronic_signatures: 20, icp_signatures: 5 });
    assert.equal(seen.init.headers["idempotency-key"], "mydatamed:signature:prof-42:rx-1");
    assert.equal(JSON.stringify(payload).includes("invasor"), false);
  });

  it("documento: sucesso mock POST /documents com workspace da sessao", async () => {
    let seen: any = null;
    const res = await handleDocWalletCreate(
      req({ externalRef: "doc-1", title: "Termo", pdfBase64, filename: "../../termo.pdf" }),
      "document", {
        env, resolveSession: async () => session,
        fetchFn: (async (url: string, init: any) => {
          seen = { url, init };
          return new Response(JSON.stringify({ success: true, document: { id: "d1",
            title: "Termo", filename: "termo.pdf", sha256: "abc", sizeBytes: 10,
            externalRef: "prof-42:doc-1" } }), { status: 201 });
        }) as any,
      });
    assert.equal(res.status, 201);
    assert.equal((await res.json()).document.documentId, "d1");
    assert.equal(seen.url, "https://dw.example/api/service/v1/documents");
    const payload = JSON.parse(seen.init.body);
    assert.equal(payload.workspace_ref, "mydatamed:prof-42");
    assert.equal(payload.filename, "termo.pdf"); // path traversal removido
    assert.equal(payload.pdf_base64, pdfBase64);
  });

  it("quota: 402 service_quota do backend vira 402 com quota e mensagem", async () => {
    const res = await handleDocWalletCreate(req(sigBody), "signature", {
      env, resolveSession: async () => session,
      fetchFn: (async () => new Response(JSON.stringify({ success: false,
        code: "service_quota", scope: "workspace", metric: "electronic_signatures",
        limit: 20, used: 20, workspace_ref: "mydatamed:prof-42", period: "2026-12" }),
        { status: 402 })) as any,
    });
    assert.equal(res.status, 402);
    const out = await res.json();
    assert.equal(out.error, "quota_exceeded");
    assert.equal(out.quota.scope, "workspace"); assert.equal(out.quota.used, 20);
    assert.match(out.message, /Franquia mensal do seu plano/);
  });

  it("ICP exige PDF: sem pdf 400 sem rede; com PDF sucesso", async () => {
    let fetchCalled = false;
    const noPdf = await handleDocWalletCreate(
      req({ ...sigBody, signatureMode: "icp" }), "signature", {
        env, resolveSession: async () => session,
        fetchFn: (async () => { fetchCalled = true; }) as any,
      });
    assert.equal(noPdf.status, 400);
    assert.equal((await noPdf.json()).error, "icp_requires_pdf");
    assert.equal(fetchCalled, false);

    let payload: any = null;
    const withPdf = await handleDocWalletCreate(
      req({ externalRef: "rx-2", title: "Receita", pdfBase64,
        parties: [{ name: "Dra. Exemplo" }], signatureMode: "icp" }), "signature", {
        env, resolveSession: async () => session,
        fetchFn: (async (_url: string, init: any) => {
          payload = JSON.parse(init.body);
          return new Response(JSON.stringify({ success: true, signature: { id: "s2",
            status: "pending", mode: "icp", source: null, parties: [] } }), { status: 201 });
        }) as any,
      });
    assert.equal(withPdf.status, 201);
    assert.equal(payload.signature_mode, "icp"); assert.equal(payload.pdf_base64, pdfBase64);
    assert.equal(payload.content, undefined);
  });

  it("validacao: JSON invalido, content+pdf juntos, sem partes, pdf falso", async () => {
    const deps = { env, resolveSession: async () => session,
      fetchFn: (async () => { throw new Error("nao deveria chamar rede"); }) as any };
    assert.equal((await handleDocWalletCreate(req("{quebrado"), "signature", deps)).status, 400);
    assert.equal((await handleDocWalletCreate(
      req({ ...sigBody, pdfBase64 }), "signature", deps)).status, 400);
    assert.equal((await handleDocWalletCreate(
      req({ ...sigBody, parties: [] }), "signature", deps)).status, 400);
    assert.equal((await handleDocWalletCreate(
      req({ externalRef: "x", title: "T", pdfBase64: Buffer.from("nao-pdf").toString("base64") }),
      "document", deps)).status, 400);
    assert.equal((await handleDocWalletCreate(
      req({ title: "sem ref", contentText: "t" }), "document", deps)).status, 400);
  });
});
