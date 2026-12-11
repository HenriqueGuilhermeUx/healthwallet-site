/**
 * Testes do cliente DocWallet de servico — contrato REAL docwallet-backend
 * PR #41 (rodada 2). Sem rede: `node --test src/lib/docwallet-service.test.ts`.
 */
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  checkDocWalletQuota, createDocWalletDocument, createDocWalletSignature,
  getDocWalletUsage, parseDocWalletWebhookEvent, resolveDocWalletTransport,
  verifyDocWalletWebhook,
} from "./docwallet-service.ts";

const env = { DOCWALLET_HIDDEN_ENABLED: "true", DOCWALLET_BASE_URL: "https://dw.example", DOCWALLET_API_KEY: "dwsk_abc.segredo" };
const docInput = { externalRef: "rx-1", title: "Receita", contentText: "texto" };
const sigInput = { externalRef: "rx-1", title: "Receita", contentText: "texto",
  parties: [{ name: "Dra. Exemplo", email: "dra@example.com" }], signatureMode: "electronic" as const };

describe("DocWallet escondido MyDataMed (contrato real #41)", () => {
  it("flag desligada: fallback service_login intacto e nenhuma rede", async () => {
    assert.equal(resolveDocWalletTransport({}), "service_login_fallback");
    let called = false;
    await assert.rejects(
      createDocWalletSignature(sigInput, { env: {}, fetchFn: (async () => { called = true; }) as any }),
      (e: any) => e.code === "disabled");
    assert.equal(called, false);
  });
  it("documento: POST /documents sem X-DocWallet-Product, payload real, resposta real", async () => {
    assert.equal(resolveDocWalletTransport(env), "api_key");
    let seen: any = null;
    const out = await createDocWalletDocument(docInput, { env, fetchFn: (async (url: string, init: any) => {
      seen = { url, init };
      return new Response(JSON.stringify({ success: true, document: { id: "d1", title: "Receita",
        filename: "documento.txt", sha256: "abc", sizeBytes: 5, externalRef: "rx-1" } }), { status: 201 });
    }) as any });
    assert.equal(out.documentId, "d1"); assert.equal(out.sha256, "abc");
    assert.equal(seen.url, "https://dw.example/api/service/v1/documents");
    assert.equal(seen.init.headers["idempotency-key"], "mydatamed:document:rx-1");
    assert.equal(seen.init.headers["x-docwallet-product"], undefined);
    const payload = JSON.parse(seen.init.body);
    assert.deepEqual(Object.keys(payload).sort(), ["content_text", "external_ref", "title"]);
  });
  it("assinatura: POST /signatures com content/parties/signature_mode (chamada separada)", async () => {
    let seen: any = null;
    const out = await createDocWalletSignature(sigInput, { env, fetchFn: (async (url: string, init: any) => {
      seen = { url, init };
      return new Response(JSON.stringify({ success: true, signature: { id: "s1", status: "pending",
        mode: "electronic", source: { kind: "text_fallback" },
        parties: [{ id: "p1", name: "Dra. Exemplo", email: "dra@example.com", url: "/sign/xyz" }] } }), { status: 201 });
    }) as any });
    assert.equal(out.signatureId, "s1"); assert.equal(out.status, "pending");
    assert.equal(seen.url, "https://dw.example/api/service/v1/signatures");
    assert.equal(seen.init.headers["idempotency-key"], "mydatamed:signature:rx-1");
    const payload = JSON.parse(seen.init.body);
    assert.equal(payload.content, "texto"); assert.equal(payload.signature_mode, "electronic");
    assert.equal(payload.workspace_ref, undefined); assert.equal(payload.plan_code, undefined);
    assert.equal(payload.file_base64, undefined);
  });
  it("402 service_quota e 409 idempotencia mapeados", async () => {
    const quota = (async () => new Response(JSON.stringify({ success: false, error: "Quota",
      code: "service_quota", limit: { kind: "icp", limit: 15, used: 15 } }), { status: 402 })) as any;
    await assert.rejects(createDocWalletSignature(sigInput, { env, fetchFn: quota }),
      (e: any) => e.code === "quota_exceeded" && e.limit.kind === "icp");
    const conflict = (async () => new Response(JSON.stringify({ success: false, error: "outro payload" }), { status: 409 })) as any;
    await assert.rejects(createDocWalletDocument(docInput, { env, fetchFn: conflict }),
      (e: any) => e.code === "idempotency_conflict");
  });
  it("usage sem query (periodo corrente da conta)", async () => {
    let url = "";
    const out = await getDocWalletUsage({ env, fetchFn: (async (u: string) => { url = u;
      return new Response(JSON.stringify({ success: true, product: "mydatamed", originPlan: "pro",
        period: "2026-12", usage: { documents: 1, signatures: 2, icp: 0, whatsapp: 0 },
        quotas: { documents: 500, signatures: 30, icp: 10, whatsapp: 300 } }), { status: 200 }); }) as any });
    assert.equal(url, "https://dw.example/api/service/v1/usage");
    assert.equal(out.usage.signatures, 2);
  });
  it("quota local ICP do Pro: teto 15, aviso em 80%", () => {
    const usage = { documents: 0, electronicSignatures: 0, icpSignatures: 15 };
    assert.equal(checkDocWalletQuota("pro", usage, "icp").allowed, false);
    assert.equal(checkDocWalletQuota("pro", { ...usage, icpSignatures: 12 }, "icp").warn80, true);
  });
  it("webhook real signature.completed: HMAC/janela/eventId", () => {
    const t = 1_800_000_000;
    const body = JSON.stringify({ eventId: "signature.completed:s1", type: "signature.completed",
      product: "mydatamed", signature: { id: "s1", status: "completed", finalHash: "h", completedAt: "2026-12-11" } });
    const sig = createHmac("sha256", "seg").update(`${t}.${body}`).digest("hex");
    assert.equal(verifyDocWalletWebhook(body, `t=${t},v1=${sig}`, "seg", t), true);
    assert.equal(verifyDocWalletWebhook(body, `t=${t},v1=${sig}`, "seg", t + 3600), false);
    assert.equal(parseDocWalletWebhookEvent(body)?.eventId, "signature.completed:s1");
    assert.equal(parseDocWalletWebhookEvent('{"event":"signature.completed"}'), null);
  });
});
