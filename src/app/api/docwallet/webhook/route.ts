/**
 * Webhook de conclusao DocWallet (frente D). DESLIGADO por padrao:
 * sem DOCWALLET_HIDDEN_ENABLED=true responde 503 (o emissor tenta de novo
 * depois) e nao escreve nada. Com a flag ligada, valida HMAC e aceita o
 * evento; a persistencia/idempotencia entra com a tabela de
 * SQL_DOCWALLET_HIDDEN_EVENTS_V1.sql (nao aplicada por esta PR).
 */
import { docWalletHiddenEnabled, verifyDocWalletWebhook } from "@/lib/docwallet-service";

export async function POST(req: Request) {
  if (!docWalletHiddenEnabled())
    return Response.json({ ok: false, error: "disabled" }, { status: 503 });
  const raw = await req.text();
  const ok = verifyDocWalletWebhook(
    raw, req.headers.get("x-docwallet-signature"), process.env.DOCWALLET_WEBHOOK_SECRET);
  if (!ok) return Response.json({ ok: false, error: "invalid_signature" }, { status: 401 });
  let event: { event?: string; external_ref?: string } = {};
  try { event = JSON.parse(raw); } catch { /* corpo ja autenticado pelo HMAC */ }
  // TODO(frente A/D): persistir evento (idempotencia por external_ref+event) e
  // atualizar o status do documento/receita correspondente.
  return Response.json({ ok: true, accepted: event.event ?? "unknown" });
}
