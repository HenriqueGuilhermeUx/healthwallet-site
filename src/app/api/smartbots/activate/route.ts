import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import {
  SMARTBOTS_ADDON_PRICE_CENTS,
  SMARTBOTS_FEATURE_KEY,
  SMARTBOTS_QUOTA,
  SMARTBOTS_STANDARD_ANSWERS,
  smartbotsEligibility,
  type SmartbotsStandardAnswers,
} from '@/lib/smartbots'

// Ativação do módulo SmartBots no portal (draft).
// - Não toca o Kapso, não contrata número, não chama o SmartBots.
//   Só registra a intenção/estado do módulo no portal e devolve o payload
//   de ativação que o SmartBots vai aplicar (função mydatamed-activation).
// - A tabela professional_smartbots_modules vem de
//   SQL_MYDATAMED_SMARTBOTS_MODULO_V1.sql (rodar no Supabase antes de usar).
// - A flag crm_smartbots é lida, nunca ligada por aqui: a liberação por plano
//   é feita pelo SQL do módulo. Sem flag, a ativação fica como rascunho.

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !serviceRoleKey) throw new Error('Supabase service role env vars missing')
  return createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
}

type ModuleStatus =
  | 'draft'
  | 'waitlist'
  | 'connect_requested'
  | 'active_pending_provisioning'
  | 'active'
  | 'paused'

async function getContext(supabase: ReturnType<typeof getSupabaseAdmin>, req: NextRequest) {
  const authHeader = req.headers.get('authorization') || ''
  const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) return null
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return null
  const userId = data.user.id

  const [{ data: subscription }, { data: flag }, { data: profile }, { data: module }, { data: calendar }] =
    await Promise.all([
      supabase.from('professional_commercial_subscriptions').select('*').eq('professional_user_id', userId).maybeSingle(),
      supabase
        .from('professional_feature_access')
        .select('*')
        .eq('professional_user_id', userId)
        .eq('feature_key', SMARTBOTS_FEATURE_KEY)
        .maybeSingle(),
      supabase.from('professional_public_profiles').select('*').eq('professional_user_id', userId).maybeSingle(),
      supabase.from('professional_smartbots_modules').select('*').eq('professional_user_id', userId).maybeSingle(),
      supabase.from('professional_calendar_integrations').select('*').eq('professional_user_id', userId).maybeSingle(),
    ])

  return { userId, subscription, flag, profile, module, calendar }
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin()
    const ctx = await getContext(supabase, req)
    if (!ctx) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const planCode = ctx.subscription?.plan_code || 'free'
    return NextResponse.json({
      ok: true,
      plan_code: planCode,
      eligibility: smartbotsEligibility(planCode),
      quota: SMARTBOTS_QUOTA[planCode] || null,
      addon_price_cents: SMARTBOTS_ADDON_PRICE_CENTS,
      flag_enabled: Boolean(ctx.flag?.enabled),
      has_calendar: Boolean(ctx.calendar),
      clinic: ctx.profile
        ? {
            display_name: ctx.profile.display_name || null,
            clinic_name: ctx.profile.clinic_name || null,
            specialty: ctx.profile.specialty || null,
            city: ctx.profile.city || null,
            state: ctx.profile.state || null,
            whatsapp: ctx.profile.whatsapp || null,
            instagram_url: ctx.profile.instagram_url || null,
            website_url: ctx.profile.website_url || null,
            booking_url: ctx.profile.booking_url || null,
          }
        : null,
      module: ctx.module || null,
    })
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Erro inesperado' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = getSupabaseAdmin()
    const ctx = await getContext(supabase, req)
    if (!ctx) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const planCode = ctx.subscription?.plan_code || 'free'
    const eligibility = smartbotsEligibility(planCode)
    if (eligibility === 'unavailable') {
      return NextResponse.json(
        { error: 'O módulo WhatsApp não está disponível no seu plano atual.', plan_code: planCode },
        { status: 403 },
      )
    }

    const body = await req.json().catch(() => ({}))
    const whatsappStatus = String(body.whatsapp_status || ctx.module?.whatsapp_status || 'later')
    const agendaSource = String(body.agenda_source || ctx.module?.agenda_source || 'calcom')
    const standardAnswers: SmartbotsStandardAnswers = {
      ...SMARTBOTS_STANDARD_ANSWERS,
      ...((ctx.module?.standard_answers as Partial<SmartbotsStandardAnswers>) || {}),
      ...((body.standard_answers as Partial<SmartbotsStandardAnswers>) || {}),
    }
    const handoff = {
      ...(ctx.module?.handoff || {}),
      ...(body.handoff || {}),
    }

    // Ligar o bot só registra a intenção: o provisionamento no SmartBots
    // (mydatamed-activation) e a conexão do número são passos separados,
    // fora desta rota. Sem número Kapso livre, o status vira fila de espera.
    let status: ModuleStatus = (ctx.module?.status as ModuleStatus) || 'draft'
    if (body.activate === true) {
      status = whatsappStatus === 'waitlist' ? 'waitlist' : 'active_pending_provisioning'
    } else if (whatsappStatus === 'waitlist') {
      status = 'waitlist'
    } else if (whatsappStatus === 'connect_requested' && status === 'draft') {
      status = 'connect_requested'
    }

    const row = {
      professional_user_id: ctx.userId,
      status,
      whatsapp_status: whatsappStatus,
      agenda_source: agendaSource,
      agenda_status: ctx.calendar ? 'connected' : 'pending',
      clinic_snapshot: ctx.profile
        ? {
            display_name: ctx.profile.display_name || null,
            clinic_name: ctx.profile.clinic_name || null,
            specialty: ctx.profile.specialty || null,
            city: ctx.profile.city || null,
            state: ctx.profile.state || null,
            whatsapp: ctx.profile.whatsapp || null,
            instagram_url: ctx.profile.instagram_url || null,
            website_url: ctx.profile.website_url || null,
            booking_url: ctx.profile.booking_url || null,
          }
        : {},
      standard_answers: standardAnswers,
      handoff,
      flag_enabled: Boolean(ctx.flag?.enabled),
      updated_at: new Date().toISOString(),
    }

    const { data, error } = await supabase
      .from('professional_smartbots_modules')
      .upsert(row, { onConflict: 'professional_user_id' })
      .select('*')
      .single()

    if (error || !data) {
      return NextResponse.json(
        { error: `${error?.message || 'Erro ao salvar o módulo'}. Rode SQL_MYDATAMED_SMARTBOTS_MODULO_V1.sql.` },
        { status: 500 },
      )
    }

    return NextResponse.json({
      ok: true,
      module: data,
      plan_code: planCode,
      eligibility,
      quota: SMARTBOTS_QUOTA[planCode] || null,
      flag_enabled: Boolean(ctx.flag?.enabled),
      next_steps:
        status === 'waitlist'
          ? ['Você está na fila de espera do número de WhatsApp. Avisamos quando houver número livre — nada será contratado sem você saber.']
          : status === 'active_pending_provisioning'
            ? [
                'Bot registrado para provisionamento no SmartBots.',
                'Próximo passo (fora do portal): aplicar o perfil "MyDataMed Clínica" no SmartBots e conectar o número via Kapso Embedded Signup.',
                'O bot só responde depois que você revisar as respostas e confirmar a conexão.',
              ]
            : ['Continue a ativação: conecte o WhatsApp, a agenda e revise as respostas.'],
    })
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Erro inesperado' }, { status: 500 })
  }
}
