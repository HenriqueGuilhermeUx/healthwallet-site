/**
 * POST /api/docwallet/signatures — pedido de assinatura no DocWallet
 * escondido (PR #33 rodada 3). DESLIGADO por padrao: sem
 * DOCWALLET_HIDDEN_ENABLED=true responde 503 sem sessao/banco/rede; fluxo
 * atual (service_login, PR #26, botao Assinar com DocWallet + bloqueio
 * tarja preta 409->ClickSign) intacto. Profissional/plano/limites vem da
 * sessao (docwallet-session.ts), nunca do corpo. Corpo: {externalRef,
 * title, contentText XOR pdfBase64, filename?, parties[{name,email?,
 * phone?}], signatureMode: electronic|icp} — ICP exige pdfBase64.
 * 402 = franquia do plano/conta acabou. Handler/testes:
 * src/lib/docwallet-create.ts.
 */
import { handleDocWalletCreate } from "@/lib/docwallet-create";
import { resolveDocWalletSession } from "@/lib/docwallet-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handleDocWalletCreate(req, "signature", { resolveSession: resolveDocWalletSession });
}
