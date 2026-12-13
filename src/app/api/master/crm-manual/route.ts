/**
 * Validação manual de CRM por consulta — somente MASTER.
 *
 * Enquanto a chave do webservice do CFM (CFM_ACCESS_KEY) não existe, o
 * caminho que funciona é: o MASTER consulta a fonte oficial pública
 * (portal do CFM / CRM estadual), confere nome + CRM/UF + situação ativa
 * e registra aqui fonte, data e quem consultou. Isso grava
 * `crm_verified_at`/`crm_verification_source` do profissional e libera a
 * assinatura pela mesma regra das rotas de envio (nada é enfraquecido).
 *
 * GET  /api/master/crm-manual — médicos e estado da validação (sem CPF)
 * POST /api/master/crm-manual — { action: 'validate' | 'revoke',
 *   professionalId, source?, attestedActive?, attestedNameMatches?, note? }
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const REVALIDATION_DAYS = 30

const MANUAL_SOURCES = new Set([
  'CFM_PORTAL_PUBLICO',
  'CRM_ESTADUAL',
  'CFM_LISTAMEDICOS',
])

function getClients() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !anon || !service) {
    throw new Error('Supabase server environment is incomplete')
  }

  return {
    authClient: createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }),
    adminClient: createClient(url, service, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }),
  }
}

function bearerToken(request: NextRequest) {
  const header = request.headers.get('authorization') || ''
  return header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
}

async function requireMaster(request: NextRequest) {
  const token = bearerToken(request)
  if (!token) throw new Error('UNAUTHORIZED')

  const { authClient, adminClient } = getClients()
  const { data: userData, error: userError } = await authClient.auth.getUser(token)
  if (userError || !userData.user) throw new Error('UNAUTHORIZED')

  const { data: member, error: memberError } = await adminClient
    .from('mydatamed_team_members')
    .select('user_id,role,active,email,display_name')
    .eq('user_id', userData.user.id)
    .maybeSingle()

  if (memberError || !member || member.role !== 'master' || !member.active) {
    throw new Error('FORBIDDEN')
  }

  return { adminClient, caller: userData.user, member }
}

function authErrorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : 'Erro interno'
  if (message === 'UNAUTHORIZED') {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }
  if (message === 'FORBIDDEN') {
    return NextResponse.json({ error: 'Apenas MASTER pode registrar validação manual de CRM.' }, { status: 403 })
  }
  return null
}

export async function GET(request: NextRequest) {
  try {
    const { adminClient } = await requireMaster(request)
    const { data, error } = await adminClient
      .from('professionals')
      .select(
        'id,full_name,professional_register,register_state,specialty,crm_verified_at,crm_check_due_at,crm_verification_source,created_at',
      )
      .eq('professional_type', 'medico')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ professionals: data || [] })
  } catch (error) {
    return authErrorResponse(error) || NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro interno' },
      { status: 500 },
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const { adminClient, caller, member } = await requireMaster(request)
    const body = await request.json().catch(() => ({}))
    const action = body.action as string
    const professionalId = body.professionalId as string

    if (!professionalId || !['validate', 'revoke'].includes(action)) {
      return NextResponse.json({ error: 'Informe professionalId e action (validate ou revoke).' }, { status: 400 })
    }

    const { data: professional, error: professionalError } = await adminClient
      .from('professionals')
      .select('id,full_name,professional_type,professional_register,register_state,crm_verified_at,crm_verification_source')
      .eq('id', professionalId)
      .maybeSingle()

    if (professionalError) {
      return NextResponse.json({ error: professionalError.message }, { status: 500 })
    }
    if (!professional) {
      return NextResponse.json({ error: 'Profissional não encontrado.' }, { status: 404 })
    }
    if (professional.professional_type !== 'medico') {
      return NextResponse.json({ error: 'Validação de CRM só se aplica a médicos.' }, { status: 400 })
    }

    if (action === 'revoke') {
      const { error } = await adminClient
        .from('professionals')
        .update({
          crm_verified_at: null,
          crm_check_due_at: null,
          crm_verification_source: null,
          crm_verified_data: {
            method: 'manual_revoked',
            revokedBy: member.email || caller.email || caller.id,
            revokedAt: new Date().toISOString(),
            previousSource: professional.crm_verification_source,
            previousVerifiedAt: professional.crm_verified_at,
          },
        })
        .eq('id', professional.id)

      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ ok: true, professionalId: professional.id, verifiedAt: null })
    }

    const source = String(body.source || '')
    if (!MANUAL_SOURCES.has(source)) {
      return NextResponse.json(
        { error: 'Informe a fonte oficial consultada (CFM_PORTAL_PUBLICO, CRM_ESTADUAL ou CFM_LISTAMEDICOS).' },
        { status: 400 },
      )
    }
    if (body.attestedActive !== true || body.attestedNameMatches !== true) {
      return NextResponse.json(
        {
          error:
            'Confirme que consultou a fonte oficial, que a situação está ativa e que o nome confere com o cadastro.',
        },
        { status: 400 },
      )
    }
    if (!professional.professional_register || !professional.register_state) {
      return NextResponse.json(
        { error: 'Profissional sem CRM/UF cadastrados; não há o que validar.' },
        { status: 400 },
      )
    }

    const now = new Date()
    const nextCheck = new Date(now.getTime() + REVALIDATION_DAYS * 24 * 60 * 60 * 1000)
    const verificationSource = `MANUAL_${source}`

    const { error } = await adminClient
      .from('professionals')
      .update({
        crm_verified_at: now.toISOString(),
        crm_check_due_at: nextCheck.toISOString(),
        crm_verification_source: verificationSource,
        crm_verified_data: {
          method: 'manual',
          source,
          fullName: professional.full_name,
          crm: professional.professional_register,
          uf: professional.register_state,
          situation: 'ATIVO',
          consultedBy: member.email || caller.email || caller.id,
          consultedAt: now.toISOString(),
          note: typeof body.note === 'string' ? body.note.slice(0, 500) : null,
        },
      })
      .eq('id', professional.id)

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    return NextResponse.json({
      ok: true,
      professionalId: professional.id,
      verifiedAt: now.toISOString(),
      nextCheckAt: nextCheck.toISOString(),
      source: verificationSource,
    })
  } catch (error) {
    return authErrorResponse(error) || NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro interno' },
      { status: 500 },
    )
  }
}
