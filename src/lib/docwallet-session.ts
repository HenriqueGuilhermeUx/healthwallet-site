/**
 * Sessao -> contexto DocWallet escondido (server-only, PR #33 rodada 3).
 *
 * Profissional vem do cookie de sessao do portal (getProfessionalFromSession,
 * mesmo padrao de /api/consultations). Plano vem de
 * professional_commercial_subscriptions.plan_code (mesma fonte do
 * staff-context p/ quotas Modo/SmartBots), resolvido no servidor — nunca
 * do corpo da requisicao. Sem assinatura/codigo desconhecido = "free"
 * (franquia minima, conservador). Codigos conferem com plans.ts
 * (free/start/pro/clinic) e com DOCWALLET_PLAN_LIMITS.
 *
 * Workspace = professionals.id (id interno, sem PII). Nenhum dado clinico
 * ou pessoal atravessa: so o documento que o profissional mandar assinar.
 */
import { getProfessionalFromSession, getSupabaseAdmin } from "@/lib/supabase-server";
import { DOCWALLET_PLAN_LIMITS, type DocWalletPlanCode } from "@/lib/docwallet-service";
import type { DocWalletSessionContext } from "@/lib/docwallet-create";

export async function resolveDocWalletSession(): Promise<DocWalletSessionContext | null> {
  const professional = await getProfessionalFromSession();
  if (!professional?.id || !professional.user_id) return null;
  let planCode: DocWalletPlanCode = "free";
  try {
    const { data } = await getSupabaseAdmin()
      .from("professional_commercial_subscriptions")
      .select("plan_code")
      .eq("professional_user_id", professional.user_id)
      .maybeSingle();
    const code = data?.plan_code as string | undefined;
    if (code && code in DOCWALLET_PLAN_LIMITS) planCode = code as DocWalletPlanCode;
  } catch {
    // Lookup indisponivel: mantem "free" (menor franquia), nunca amplia.
  }
  return { professionalId: professional.id, userId: professional.user_id, planCode };
}
