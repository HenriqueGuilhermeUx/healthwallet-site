/**
 * Testes do cliente DocWallet de servico (frente D). Sem rede, sem dependencias:
 * `node --test src/lib/docwallet-service.test.ts` (Node 22+, type stripping).
 */
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  checkDocWalletQuota, createDocWalletDocument, resolveDocWalletTransport,
  verifyDocWalletWebhook,
} from "./docwallet-service.ts";

const input = {
  externalRef: "rx-1", title: "Receita", kind: "prescription", contentText: "texto",
  parties: [{ name: "Dra. Exemplo", email: "dra@example.com" }],
  signatureMode: "electronic" as const, workspaceRef: "prof-1", userRef: "prof-1",
  planCode: "pro" as const,
};

describe("DocWallet escondido MyDataMed", () => {
  it("flag desligada: fallback service_login intacto e nenhuma rede", async () => {
    assert.equal(resolveDocWalletTransport({}), "service_login_fallback");
    let called = false;
    await assert.rejects(
      createDocWalletDocument(input, { env: {}, fetchFn: (async () => { called = true; }) as any }),
      (e: any) => e.code === "disabled");
    assert.equal(called, false);
  });
  it("flag ligada + chave: transporte api_key e chamada do contrato proposto", async () => {
    const env = { DOCWALLET_HIDDEN_ENABLED: "true", DOCWALLET_BASE_URL: "https://dw.example", DOCWALLET_API_KEY: "k" };
    assert.equal(resolveDocWalletTransport(env), "api_key");
    let seen: any = null;
    const out = await createDocWalletDocument(input, { env, fetchFn: (async (url: string, init: any) => {
      seen = { url, init };
      return new Response(JSON.stringify({ document: { id: "d1" }, signature: { id: "s1", status: "pending" } }), { status: 201 });
    }) as any });
    assert.deepEqual(out, { documentId: "d1", signatureId: "s1", status: "pending" });
    assert.equal(seen.url, "https://dw.example/api/service/v1/documents");
    assert.equal(seen.init.headers["idempotency-key"], "mydatamed:rx-1");
  });
  it("quota ICP do Pro: teto 15, aviso em 80%", () => {
    const usage = { documents: 0, electronicSignatures: 0, icpSignatures: 15 };
    assert.equal(checkDocWalletQuota("pro", usage, "icp").allowed, false);
    assert.equal(checkDocWalletQuota("pro", { ...usage, icpSignatures: 12 }, "icp").warn80, true);
  });
  it("webhook HMAC valido/invalido/replay", () => {
    const t = 1_800_000_000; const body = '{"event":"signature.completed"}';
    const sig = createHmac("sha256", "seg").update(`${t}.${body}`).digest("hex");
    assert.equal(verifyDocWalletWebhook(body, `t=${t},v1=${sig}`, "seg", t), true);
    assert.equal(verifyDocWalletWebhook(body, `t=${t},v1=${sig}`, "seg", t + 3600), false);
    assert.equal(verifyDocWalletWebhook(body, null, "seg", t), false);
  });
});
