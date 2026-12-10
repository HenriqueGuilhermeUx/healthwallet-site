// GET/POST/DELETE /api/staff/memory — memória da Maya com opt-in.
// Fase 1 — Maya Nível 2 (estilo Dot, §8.5 decisão 12).
//
// - Sem opt-in, cada conversa começa do zero (comportamento atual): POST
//   responde 403 memory_opt_in_required. O opt-in é o toggle em
//   /api/staff/delegation (memory_opt_in) e na UI da Maya.
// - Só as chaves da allowlist (tom da clínica, preferências do profissional).
//   NUNCA conteúdo clínico nem dado de paciente — a rota recusa qualquer
//   outra chave, e o valor é texto curto do próprio profissional.
// - DELETE apaga TUDO (todas as chaves) e registra memory_cleared.
// Escopo: profissional + produto 'mydatamed' — sem memória compartilhada
// entre produtos. Sem token → 401.

import { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-server'
import { staffJson, validateStaffSession } from '@/lib/staff'
import { logMayaAction } from '@/lib/maya-actions'
import {
  MAYA_MEMORY_KEYS,
  MAYA_PRODUCT,
  type MayaMemoryEntry,
  type MayaMemoryKey,
} from '@/lib/maya-level2'

export const dynamic = 'force-dynamic'

const TABLE = 'professional_maya_memory'
const MAX_VALUE_LENGTH = 2000

async function memoryOptIn(userId: string): Promise<boolean> {
  const admin = getSupabaseAdmin()
  const { data } = await admin
    .from('professional_maya_delegation')
    .select('memory_opt_in')
    .eq('professional_user_id', userId)
    .eq('product', MAYA_PRODUCT)
    .maybeSingle()
  return (data as Record<string, unknown> | null)?.memory_opt_in === true
}

export async function GET(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from(TABLE)
      .select('key, value, updated_at')
      .eq('professional_user_id', user.id)
      .eq('product', MAYA_PRODUCT)
      .order('key', { ascending: true })
    if (error) return staffJson({ success: false, error: 'memory_unavailable' }, 503)

    const entries: MayaMemoryEntry[] = (data || []).map((row: Record<string, unknown>) => ({
      key: String(row.key || ''),
      value: String(row.value || ''),
      updatedAt: String(row.updated_at || ''),
    }))
    return staffJson({ success: true, memory: entries })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'memory_unavailable'
    console.error('[Staff memory]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    if (!(await memoryOptIn(user.id))) {
      return staffJson({ success: false, error: 'memory_opt_in_required' }, 403)
    }

    const body = await req.json().catch(() => ({}))
    const key = String(body?.key || '')
    const value = String(body?.value || '').trim().slice(0, MAX_VALUE_LENGTH)
    if (!(MAYA_MEMORY_KEYS as readonly string[]).includes(key)) {
      return staffJson({ success: false, error: 'invalid_memory_key' }, 400)
    }
    if (!value) return staffJson({ success: false, error: 'value_required' }, 400)

    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from(TABLE)
      .upsert(
        {
          professional_user_id: user.id,
          product: MAYA_PRODUCT,
          key: key as MayaMemoryKey,
          value,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'professional_user_id,product,key' },
      )
      .select('key, value, updated_at')
      .single()
    if (error || !data) return staffJson({ success: false, error: 'memory_unavailable' }, 503)

    await logMayaAction(user.id, 'memory_updated', { key }, 1)
    return staffJson({
      success: true,
      entry: {
        key: String((data as Record<string, unknown>).key || ''),
        value: String((data as Record<string, unknown>).value || ''),
        updatedAt: String((data as Record<string, unknown>).updated_at || ''),
      } satisfies MayaMemoryEntry,
    })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'memory_unavailable'
    console.error('[Staff memory]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const admin = getSupabaseAdmin()
    const { error } = await admin
      .from(TABLE)
      .delete()
      .eq('professional_user_id', user.id)
      .eq('product', MAYA_PRODUCT)
    if (error) return staffJson({ success: false, error: 'memory_unavailable' }, 503)

    await logMayaAction(user.id, 'memory_cleared', {}, 1)
    return staffJson({ success: true, cleared: true })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'memory_unavailable'
    console.error('[Staff memory]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
