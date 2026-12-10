// GET/POST /api/staff/delegation — delegação de Nível 2 da Maya.
// Fase 1 — Maya Nível 2 (§8.2/§8.3 da proposta).
//
// GET: devolve a delegação do profissional (padrão: Nível 1, teto 5/dia,
// memória desligada) quando ainda não há linha em professional_maya_delegation.
// POST { level: 1 | 2, daily_followup_cap?: 1..10, memory_opt_in?: boolean }:
// concede (level 2) ou revoga (level 1) a delegação. Revogada, a Maya volta
// ao Nível 1 na hora — um só lugar, um toque (decisão 14). Cada mudança fica
// registrada em professional_maya_actions.
// Escopo: profissional + produto 'mydatamed' — uma Maya por produto.
// Sem token → 401. Tabela criada por SQL_MAYA_NIVEL2_V1.sql (rodar no
// Supabase SQL Editor; sem ela, a rota responde 503 delegation_unavailable).

import { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { logMayaAction } from '@/lib/maya-actions'
import {
  DEFAULT_DELEGATION,
  MAYA_LEVEL2_DAILY_FOLLOWUP_CAP_MAX,
  MAYA_PRODUCT,
  type MayaDelegation,
} from '@/lib/maya-level2'

export const dynamic = 'force-dynamic'

const TABLE = 'professional_maya_delegation'

function toDelegation(row: Record<string, unknown> | null): MayaDelegation {
  if (!row) return { ...DEFAULT_DELEGATION }
  return {
    level: row.level === 2 ? 2 : 1,
    dailyFollowupCap:
      typeof row.daily_followup_cap === 'number' && row.daily_followup_cap >= 1
        ? row.daily_followup_cap
        : DEFAULT_DELEGATION.dailyFollowupCap,
    memoryOptIn: row.memory_opt_in === true,
    revokedAt: (row.revoked_at as string | null) || null,
  }
}

export async function GET(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from(TABLE)
      .select('level, daily_followup_cap, memory_opt_in, revoked_at')
      .eq('professional_user_id', user.id)
      .eq('product', MAYA_PRODUCT)
      .maybeSingle()
    if (error) return staffJson({ success: false, error: 'delegation_unavailable' }, 503)
    return staffJson({ success: true, delegation: toDelegation(data as Record<string, unknown> | null) })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'delegation_unavailable'
    console.error('[Staff delegation]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const body = await req.json().catch(() => ({}))
    const level = body?.level === 2 ? 2 : body?.level === 1 ? 1 : null
    if (level === null) return staffJson({ success: false, error: 'invalid_level' }, 400)
    const capRaw = body?.daily_followup_cap
    const dailyFollowupCap =
      typeof capRaw === 'number' && Number.isInteger(capRaw) && capRaw >= 1 && capRaw <= MAYA_LEVEL2_DAILY_FOLLOWUP_CAP_MAX
        ? capRaw
        : DEFAULT_DELEGATION.dailyFollowupCap
    const memoryOptIn = body?.memory_opt_in === true

    const admin = getSupabaseAdmin()
    const { data: existing } = await admin
      .from(TABLE)
      .select('level, daily_followup_cap, memory_opt_in')
      .eq('professional_user_id', user.id)
      .eq('product', MAYA_PRODUCT)
      .maybeSingle()
    const prevLevel = (existing as Record<string, unknown> | null)?.level === 2 ? 2 : 1

    const { data, error } = await admin
      .from(TABLE)
      .upsert(
        {
          professional_user_id: user.id,
          product: MAYA_PRODUCT,
          level,
          daily_followup_cap: dailyFollowupCap,
          memory_opt_in: memoryOptIn,
          revoked_at: level === 1 ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'professional_user_id,product' },
      )
      .select('level, daily_followup_cap, memory_opt_in, revoked_at')
      .single()
    if (error || !data) return staffJson({ success: false, error: 'delegation_unavailable' }, 503)

    const delegation = toDelegation(data as Record<string, unknown>)
    if (prevLevel !== level) {
      await logMayaAction(
        user.id,
        level === 2 ? 'delegation_granted' : 'delegation_revoked',
        { level, daily_followup_cap: dailyFollowupCap },
        level,
      )
    } else {
      await logMayaAction(user.id, 'delegation_updated', { level, daily_followup_cap: dailyFollowupCap, memory_opt_in: memoryOptIn }, level)
    }
    return staffJson({ success: true, delegation })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'delegation_unavailable'
    console.error('[Staff delegation]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
