// GET /api/staff/actions — registro de ações da Maya.
// Fase 1 — Maya Nível 2 (§8.3, item 6 da proposta): cada ação da Maya (até
// um rascunho criado) fica num registro visível ao profissional — o quê,
// quando, com qual delegação. Só leitura; a escrita é feita pelas rotas do
// portal via service role (ver src/lib/maya-actions.ts).
// Escopo: profissional + produto 'mydatamed'. Sem token → 401.

import { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { MAYA_PRODUCT, type MayaActionRecord } from '@/lib/maya-level2'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const limitRaw = Number(req.nextUrl.searchParams.get('limit') || 50)
    const limit = Number.isInteger(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? limitRaw : 50

    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('professional_maya_actions')
      .select('id, action, detail, delegation_level, created_at')
      .eq('professional_user_id', user.id)
      .eq('product', MAYA_PRODUCT)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) return staffJson({ success: false, error: 'actions_unavailable' }, 503)

    const actions: MayaActionRecord[] = (data || []).map((row: Record<string, unknown>) => ({
      id: String(row.id),
      action: String(row.action || ''),
      detail: (row.detail as Record<string, unknown>) || {},
      delegationLevel: typeof row.delegation_level === 'number' ? row.delegation_level : 1,
      createdAt: String(row.created_at || ''),
    }))
    return staffJson({ success: true, actions })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'actions_unavailable'
    console.error('[Staff actions]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
