// Registro de ações da Maya — server-only (usa o service role).
// Toda ação da Maya (até um rascunho criado) fica em
// professional_maya_actions, visível ao profissional em /api/staff/actions.
// Escopo: profissional + produto 'mydatamed' — uma Maya por produto (§8.3).

import { getSupabaseAdmin } from '@/lib/supabase-server'
import { MAYA_PRODUCT, type MayaActionKind } from '@/lib/maya-level2'

export async function logMayaAction(
  userId: string,
  action: MayaActionKind,
  detail: Record<string, unknown>,
  delegationLevel: 1 | 2,
): Promise<void> {
  try {
    const admin = getSupabaseAdmin()
    await admin.from('professional_maya_actions').insert({
      professional_user_id: userId,
      product: MAYA_PRODUCT,
      action,
      detail,
      delegation_level: delegationLevel,
    })
  } catch {
    // O registro nunca pode quebrar a ação em si; falha silenciosa aqui.
  }
}
