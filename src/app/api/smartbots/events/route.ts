import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { SMARTBOTS_EVENT_TYPES, isSmartbotsEventType } from '@/lib/smartbots'

// Costura bot → portal (draft).
// O SmartBots emite eventos para cá com o segredo compartilhado
// (AUTOMATION_API_SECRET / N8N_AUTOPILOT_SECRET). Esta rota só aceita os
// 6 tipos do módulo, força source_app='smartbots' e grava em
// automation_events — o mesmo destino do POST /api/automation/event.
// O portal não compartilha banco com o SmartBots.
//
// professional_id dos eventos = professional_user_id (auth.users) do
// profissional no MyDataMed. É a mesma chave que o portal usa para listar
// os handoffs pendentes no GET abaixo.

// GET: lista handoffs pendentes do profissional (painel do /whatsapp).
export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin()
    const authHeader = req.headers.get('authorization') || ''
    const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
    if (!token) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const status = req.nextUrl.searchParams.get('status') || 'pending'
    const limit = Math.min(Number(req.nextUrl.searchParams.get('limit') || 20), 100)
    const { data: events, error: listError } = await supabase
      .from('automation_events')
      .select('*')
      .eq('source_app', 'smartbots')
      .eq('professional_id', data.user.id)
      .eq('event_type', 'smartbot.handoff_requested')
      .eq('status', status)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (listError) return NextResponse.json({ error: listError.message }, { status: 500 })
    return NextResponse.json({ ok: true, events: events || [] })
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Erro inesperado' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin()
    if (!hasAutomationSecret(req)) return NextResponse.json({ error: 'Segredo inválido' }, { status: 401 })

    const body = await req.json().catch(() => ({}))
    if (!isSmartbotsEventType(body.event_type)) {
      return NextResponse.json(
        { error: `event_type inválido. Aceitos: ${SMARTBOTS_EVENT_TYPES.join(', ')}` },
        { status: 400 },
      )
    }
    if (!body.professional_id) {
      return NextResponse.json({ error: 'professional_id obrigatório' }, { status: 400 })
    }

    const eventPayload = {
      event_type: body.event_type,
      source_app: 'smartbots',
      source_table: body.source_table || null,
      source_id: body.source_id || null,
      actor_user_id: body.actor_user_id || null,
      actor_role: 'system',
      patient_id: body.patient_id || null,
      professional_id: body.professional_id,
      care_link_id: body.care_link_id || null,
      task_id: body.task_id || null,
      appointment_id: body.appointment_id || null,
      charge_id: body.charge_id || null,
      payload: body.payload || {},
      metadata: { ...(body.metadata || {}), created_by_api: true, bridge: 'smartbots-events' },
      status: 'pending',
      priority: body.event_type === 'smartbot.handoff_requested' ? 1 : 5,
      scheduled_for: new Date().toISOString(),
    }

    const { data: event, error } = await supabase.from('automation_events').insert(eventPayload).select('*').single()
    if (error || !event) {
      return NextResponse.json({ error: error?.message || 'Erro ao criar evento' }, { status: 500 })
    }
    return NextResponse.json({ ok: true, event })
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Erro inesperado' }, { status: 500 })
  }
}

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Supabase service role env vars missing')
  return createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
}

function hasAutomationSecret(req: NextRequest) {
  const expected = process.env.AUTOMATION_API_SECRET || process.env.N8N_AUTOPILOT_SECRET
  if (!expected) return false
  return req.headers.get('x-automation-secret') === expected || req.nextUrl.searchParams.get('secret') === expected
}
