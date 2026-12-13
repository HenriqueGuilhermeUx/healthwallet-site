/**
 * Testes do cliente DocWallet PDF-real (receita assina o PDF formatado).
 * Sem rede: fetch global mockado (login de serviço + request-pdf).
 * `node --test src/lib/docwallet-pdf.test.ts`
 */
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  createDocwalletPdfSignatureRequest,
  downloadDocwalletRealSignedPdf,
} from "./docwallet.ts";

process.env.DOCWALLET_API_URL = "https://dw.example";
process.env.DOCWALLET_SERVICE_EMAIL = "servico@example.com";
process.env.DOCWALLET_SERVICE_PASSWORD = "segredo-de-teste";

const pdfBytes = Buffer.from("%PDF-1.7\n% receita formatada de teste\n%%EOF\n");
const pdfSha256 = crypto.createHash("sha256").update(pdfBytes).digest("hex");

let calls: { url: string; init: any }[] = [];

function mockFetch(handler: (url: string, init: any) => Response) {
  calls = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, init });
    if (url.endsWith("/api/auth/login")) {
      return new Response(JSON.stringify({ success: true, session: "tok-1" }), { status: 200 });
    }
    return handler(url, init);
  };
}

describe("DocWallet PDF real (cliente)", () => {
  beforeEach(() => { calls = []; });

  it("envia os bytes originais do PDF em multipart para request-pdf", async () => {
    mockFetch(() => new Response(JSON.stringify({
      success: true,
      request: {
        id: "req-1", title: "Receita #1", content_hash: pdfSha256, status: "pending",
        source: { kind: "uploaded_pdf", filename: "receita_1.pdf", sha256: pdfSha256, sizeBytes: pdfBytes.length },
        parties: [{ id: "p1", name: "Dra. Exemplo", code: "abc", url: "/sign/abc", status: "pending" }],
      },
    }), { status: 201 }));

    const req = await createDocwalletPdfSignatureRequest({
      title: "Receita #1 — Dra. Exemplo",
      pdf: pdfBytes,
      filename: "receita_1.pdf",
      parties: [{ name: "Dra. Exemplo", email: "dra@example.com" }],
    });

    assert.equal(req.id, "req-1");
    assert.equal(req.source?.sha256, pdfSha256);
    const call = calls.find((c) => c.url.endsWith("/api/signatures/request-pdf"));
    assert.ok(call, "chamou request-pdf");
    assert.equal(call.init.headers.Authorization, "Bearer tok-1");
    const form = call.init.body as FormData;
    assert.equal(form.get("title"), "Receita #1 — Dra. Exemplo");
    assert.deepEqual(JSON.parse(String(form.get("parties"))),
      [{ name: "Dra. Exemplo", email: "dra@example.com" }]);
    const file = form.get("file") as File;
    assert.equal(file.name, "receita_1.pdf");
    assert.equal(file.type, "application/pdf");
    const sent = Buffer.from(await file.arrayBuffer());
    assert.deepEqual(sent, pdfBytes, "bytes enviados são os originais, sem regenerar");
  });

  it("recusa arquivo que não é PDF antes de qualquer rede", async () => {
    mockFetch(() => new Response("{}", { status: 201 }));
    await assert.rejects(
      createDocwalletPdfSignatureRequest({
        title: "x", pdf: Buffer.from("texto puro"), filename: "x.pdf",
        parties: [{ name: "Dra. Exemplo" }],
      }),
      /não é um PDF válido/,
    );
    assert.equal(calls.length, 0);
  });

  it("document-real.pdf: devolve bytes; 404 (fluxo de texto) vira null", async () => {
    mockFetch(() => new Response(pdfBytes, {
      status: 200, headers: { "content-type": "application/pdf" },
    }));
    const final = await downloadDocwalletRealSignedPdf("req-1");
    assert.deepEqual(final, pdfBytes);

    mockFetch(() => new Response(JSON.stringify({ success: false, error: "sem PDF original" }), { status: 404 }));
    assert.equal(await downloadDocwalletRealSignedPdf("req-texto"), null);
  });
});
