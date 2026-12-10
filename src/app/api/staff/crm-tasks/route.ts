// POST /api/staff/crm-tasks — criar tarefa CRM aprovada pela Maya.
// Fase 1 — expansão (Nível 1). A Maya só RASCUNHA a tarefa no chat; a
// criação de verdade passa por aqui e só acontece quando o profissional
// toca em “Pode salvar”. Nada é criado sem esse toque.
// Tipos válidos: os mesmos da página /crm (TASK_TYPES).

import { NextRequest } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase-server'
import { staffJson, validateStaffSession } from '@/lib/staff'

export const dynamic = 'force-dynamic'

const TASK_TYPES = ['reminder', 'follow_up', 'post_consultation', 'payment', 'document', 'manual'] as const

export async function POST(req: NextRequest) {
  try {
    const user = await validateStaffSession(req)
    if (!user?.id) return staffJson({ success: false, error: 'unauthorized' }, 401)

    const body = await req.json().catch(() => ({}))
    const taskType = String(body?.task_type || 'follow_up')
    const title = String(body?.title || '').trim().slice(0, 200)
    const dueAt = body?.due_at ? String(body.due_at).slice(0, 10) : null
    const channel = String(body?.channel || 'manual').slice(0, 50)

    if (!title) return staffJson({ success: false, error: 'title_required' }, 400)
    if (!(TASK_TYPES as readonly string[]).includes(taskType)) {
      return staffJson({ success: false, error: 'invalid_task_type' }, 400)
    }
    if (dueAt && !/^\d{4}-\d{2}-\d{2}$/.test(dueAt)) {
      return staffJson({ success: false, error: 'invalid_due_at' }, 400)
    }

    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('professional_crm_tasks')
      .insert({
        professional_user_id: user.id,
        task_type: taskType,
        title,
        description: String(body?.description || '').trim().slice(0, 1000) || null,
        due_at: dueAt,
        channel,
        status: 'pending',
        metadata: { created_by: 'maya', approved_by_professional: true },
      })
      .select('id, task_type, title, due_at, status')
      .single()

    if (error || !data) {
      return staffJson({ success: false, error: 'task_create_failed' }, 500)
    }

    return staffJson({ success: true, task: data })
  } catch (error: unknown) {
    const err = error as { code?: unknown; status?: number }
    const code = typeof err?.code === 'string' && err.code ? err.code : 'task_create_failed'
    console.error('[Staff crm-tasks]', code)
    return staffJson({ success: false, error: code }, Number(err?.status || 502))
  }
}
