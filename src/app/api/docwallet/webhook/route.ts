/**
 * Webhook de conclusao DocWallet (contrato docwallet-backend #41, rodada 3).
 * DESLIGADO por padrao: sem DOCWALLET_HIDDEN_ENABLED=true responde 503 e
 * nao escreve nada. Evento: SOMENTE signature.completed; headers
 * X-DocWallet-Signature (t=,v1= HMAC de "t.rawBody", 300s) e
 * X-DocWallet-Event-Id. Dedupe persistente por eventId em
 * docwallet_hidden_events (SQL_DOCWALLET_HIDDEN_EVENTS_V1.sql, NAO
 * aplicado): replay = 200 sem reprocessar; store indisponivel = 503
 * (retry do emissor), nunca 200 sem dedupe.
 */
import {
  docWalletHiddenEnabled, parseDocWalletWebhookEvent,
  processDocWalletWebhookOnce, verifyDocWalletWebhook,
} from "@/lib/docwallet-service";
import { getSupabaseAdmin } from "@/lib/supabase-server";

export async function POST(req: Request) {
  if (!docWalletHiddenEnabled())
    return Response.json({ ok: false, error: "disabled" }, { status: 503 });
  const secret = process.env.DOCWALLET_WEBHOOK_SECRET;
  if (!secret) return Response.json({ ok: false, error: "not_configured" }, { status: 503 });
  const raw = await req.text();
  if (!verifyDocWalletWebhook(raw, req.headers.get("x-docwallet-signature"), secret))
    return Response.json({ ok: false, error: "invalid_signature" }, { status: 401 });
  const event = parseDocWalletWebhookEvent(raw);
  if (!event || event.type !== "signature.completed")
    return Response.json({ ok: false, error: "invalid_event" }, { status: 400 });
  const headerEventId = req.headers.get("x-docwallet-event-id");
  if (headerEventId && headerEventId !== event.eventId)
    return Response.json({ ok: false, error: "event_id_mismatch" }, { status: 400 });
  if (event.product && event.product !== "mydatamed")
    return Response.json({ ok: false, error: "wrong_product" }, { status: 400 });
  const admin = getSupabaseAdmin();
  const store = {
    claim: async (eventId: string) => {
      const { error } = await admin.from("docwallet_hidden_events").insert({
        event_id: eventId, event_type: event.type,
        signature_id: event.signature?.id ?? null,
      });
      if (!error) return true;
      if ((error as { code?: string }).code === "23505") return false;
      throw error;
    },
    release: async (eventId: string) => {
      await admin.from("docwallet_hidden_events").delete().eq("event_id", eventId);
    },
  };
  try {
    const { duplicate } = await processDocWalletWebhookOnce(event.eventId, store, async () => {
      // TODO pos-tabela: atualizar status do documento/receita pelo signature.id.
      console.log("[DocWallet webhook] signature.completed", event.eventId);
    });
    return Response.json({ ok: true, accepted: event.type, eventId: event.eventId, duplicate });
  } catch {
    return Response.json({ ok: false, error: "dedupe_store_unavailable" }, { status: 503 });
  }
}
