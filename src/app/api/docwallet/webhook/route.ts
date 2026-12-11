/**
 * Webhook de conclusao DocWallet (contrato REAL docwallet-backend #41).
 * DESLIGADO por padrao: sem DOCWALLET_HIDDEN_ENABLED=true responde 503
 * (emissor faz retry/backoff; atencao: tentativas sao finitas — nao deixar
 * desligado com webhook cadastrado por muito tempo) e nao escreve nada.
 * Evento real hoje: SOMENTE signature.completed, payload
 * {eventId,type,product,signature:{id,title,status,finalHash,completedAt}}
 * (sem external_ref), headers X-DocWallet-Signature (t=,v1= HMAC, 300s) e
 * X-DocWallet-Event-Id. Dedupe/persistencia por eventId entra com a tabela
 * de SQL_DOCWALLET_HIDDEN_EVENTS_V1.sql (nao aplicada por esta PR).
 */
import { docWalletHiddenEnabled, parseDocWalletWebhookEvent, verifyDocWalletWebhook } from "@/lib/docwallet-service";

export async function POST(req: Request) {
  if (!docWalletHiddenEnabled())
    return Response.json({ ok: false, error: "disabled" }, { status: 503 });
  const raw = await req.text();
  const ok = verifyDocWalletWebhook(
    raw, req.headers.get("x-docwallet-signature"), process.env.DOCWALLET_WEBHOOK_SECRET);
  if (!ok) return Response.json({ ok: false, error: "invalid_signature" }, { status: 401 });
  const event = parseDocWalletWebhookEvent(raw);
  if (!event) return Response.json({ ok: false, error: "invalid_event" }, { status: 400 });
  // TODO: persistir com idempotencia por event.eventId e atualizar o status
  // do documento/receita pelo signature.id (mapeamento local, sem external_ref).
  return Response.json({ ok: true, accepted: event.type, eventId: event.eventId });
}
