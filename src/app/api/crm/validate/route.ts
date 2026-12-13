/**
 * POST /api/crm/validate
 *
 * Valida o CRM do profissional logado contra a base do CFM (Listamedicos).
 * Se sucesso, atualiza `professionals.crm_verified_at` e `crm_verified_data`.
 *
 * Segurança:
 * - O CRM/UF consultados são SEMPRE os cadastrados no perfil do profissional
 *   logado. O body é ignorado de propósito: aceitar CRM/UF do cliente
 *   permitiria validar o registro ativo de outro médico na própria conta.
 * - Só grava a validação se o CFM retornar situação ativa E nome compatível
 *   com o nome cadastrado E número/UF iguais aos cadastrados. Divergência
 *   não grava nada e não libera assinatura.
 *
 * Resposta (sucesso):
 *   { ok: true, active: true, situation, fullName, specialty,
 *     verifiedAt, nextCheckAt, source: 'CFM_LISTAMEDICOS' }
 * Resposta (falha): { ok: false, code, error, ... }
 *   code: NOT_AUTHENTICATED | NOT_MEDICO | REGISTER_MISSING |
 *         CRM_UNAVAILABLE (503, sem CFM_ACCESS_KEY) | CFM_QUERY_FAILED |
 *         CRM_NOT_FOUND | CRM_INACTIVE | CRM_NAME_MISMATCH |
 *         CRM_NAME_UNAVAILABLE | CRM_REGISTER_MISMATCH | SAVE_FAILED
 */

import { NextResponse } from 'next/server';
import { getSupabaseAdmin, getProfessionalFromSession } from '@/lib/supabase-server';
import { validateCRM } from '@/lib/cfm';
import { namesMatch, normalizeRegister, normalizeUf } from '@/lib/crm-validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REVALIDATION_DAYS = 30; // revalidar todo mês

function fail(code: string, error: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, code, error, ...extra }, { status });
}

export async function POST() {
  try {
    const professional = await getProfessionalFromSession();
    if (!professional) {
      return fail('NOT_AUTHENTICATED', 'Não autenticado', 401);
    }
    if (professional.professional_type !== 'medico') {
      return fail(
        'NOT_MEDICO',
        'Validação CFM só se aplica a médicos. Outros conselhos têm endpoints próprios.',
        400,
      );
    }

    const crm = professional.professional_register;
    const uf = professional.register_state;

    if (!crm || !uf) {
      return fail(
        'REGISTER_MISSING',
        'Cadastre seu número de CRM e a UF no perfil antes de validar.',
        400,
      );
    }

    let result;
    try {
      result = await validateCRM({ crm, uf });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      // Sem a chave do CFM a validação automática não existe: responder com
      // honestidade, sem fingir que validou e sem expor instrução interna.
      if (msg.includes('CFM_ACCESS_KEY')) {
        return fail(
          'CRM_UNAVAILABLE',
          'Validação automática indisponível no momento. Seu CRM ainda não foi validado e a assinatura segue bloqueada até a validação ser concluída.',
          503,
        );
      }
      return fail('CFM_QUERY_FAILED', `Falha na consulta ao CFM: ${msg}`, 502);
    }

    if (!result.found) {
      return fail(
        'CRM_NOT_FOUND',
        'CRM não encontrado na base do CFM. Confira o número e a UF cadastrados no seu perfil.',
        404,
        { verifiedAt: null },
      );
    }

    if (!result.active) {
      // CRM existe mas está irregular — não atualiza `crm_verified_at`
      return fail(
        'CRM_INACTIVE',
        'CRM encontrado, mas a situação no CFM não está ativa. A assinatura segue bloqueada até a regularização.',
        200,
        { situation: result.situation, active: false },
      );
    }

    // O registro retornado precisa ser o do próprio profissional.
    if (
      (result.crm && normalizeRegister(result.crm) !== normalizeRegister(crm)) ||
      (result.uf && normalizeUf(result.uf) !== normalizeUf(uf))
    ) {
      return fail(
        'CRM_REGISTER_MISMATCH',
        'A consulta ao CFM retornou um registro diferente do CRM/UF cadastrados no seu perfil. Nada foi validado.',
        200,
        { active: true, situation: result.situation },
      );
    }

    if (!result.fullName) {
      return fail(
        'CRM_NAME_UNAVAILABLE',
        'A consulta ao CFM não retornou o nome do registro, então não foi possível confirmar que o CRM é seu. Nada foi validado.',
        200,
        { active: true, situation: result.situation },
      );
    }

    if (!namesMatch(professional.full_name, result.fullName)) {
      return fail(
        'CRM_NAME_MISMATCH',
        'O nome retornado pelo CFM para este CRM não confere com o nome cadastrado no seu perfil. Confira seus dados cadastrais; nada foi validado e a assinatura segue bloqueada.',
        200,
        { active: true, situation: result.situation },
      );
    }

    const now = new Date();
    const nextCheck = new Date(now.getTime() + REVALIDATION_DAYS * 24 * 60 * 60 * 1000);

    // CRM ativo e identidade conferida — persiste a validação
    const admin = getSupabaseAdmin();
    const { error: updateError } = await admin
      .from('professionals')
      .update({
        crm_verified_at: now.toISOString(),
        crm_check_due_at: nextCheck.toISOString(),
        crm_verification_source: 'CFM_LISTAMEDICOS',
        crm_verified_data: {
          fullName: result.fullName,
          crm: result.crm || crm,
          uf: result.uf || uf,
          specialty: result.specialty,
          situation: result.situation,
        },
        // Se vier especialidade oficial do CFM e o médico não preencheu, usa o do CFM
        specialty: result.specialty || professional.specialty,
      })
      .eq('id', professional.id);

    if (updateError) {
      return fail('SAVE_FAILED', `Falha ao salvar validação: ${updateError.message}`, 500);
    }

    return NextResponse.json({
      ok: true,
      active: true,
      situation: result.situation,
      fullName: result.fullName,
      specialty: result.specialty,
      verifiedAt: now.toISOString(),
      nextCheckAt: nextCheck.toISOString(),
      source: 'CFM_LISTAMEDICOS',
    });
  } catch (err) {
    console.error('[crm/validate]', err);
    return fail(
      'INTERNAL_ERROR',
      err instanceof Error ? err.message : 'Erro interno',
      500,
    );
  }
}
