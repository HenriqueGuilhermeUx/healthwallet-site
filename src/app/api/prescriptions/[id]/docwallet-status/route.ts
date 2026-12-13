/**
 * POST /api/prescriptions/[id]/docwallet-status
 *
 * Sincroniza o status da assinatura DocWallet da receita e, quando o
 * DocWallet marca o request como 'completed', finaliza igual ao webhook
 * ClickSign (upload_done):
 *   1) Busca o evidence no DocWallet (hashes + trilha de evidências)
 *   2) Baixa o PDF final real do DocWallet (original + página de
 *      evidências, document-real.pdf) e substitui o arquivo no bucket;
 *      marca a receita como 'assinada' (pdf_assinado_url validade 7 dias).
 *      Se o download falhar, mantém o PDF original guardado no envio.
 *   3) Insere em `received_documents` (app do paciente) com
 *      digital_signature.provider='DocWallet' — sem CPF/IP/geolocalização
 *      (esses ficam só na auditoria server-side)
 *   4) Insere a notificação e envia o e-mail ao paciente (Resend)
 *   5) Grava o evento em `docwallet_signature_events`
 *
 * Idempotente: se a receita já está 'assinada', devolve o estado atual sem
 * duplicar documentos/notificações/e-mails.
 *
 * O DocWallet NÃO tem webhook de assinatura para o MyDataMed (não há
 * endpoint de callback registrado no backend dele). Por isso a sincronização
 * é por polling: o front chama este endpoint enquanto a receita estiver
 * 'aguardando_assinatura' com provider docwallet (ver PATCH-APLICAR.md).
 * Se um dia o backend DocWallet ganhar webhook, este endpoint vira o
 * handler interno — a finalização já está isolada em finalizeSigned().
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin, getProfessionalFromSession } from '@/lib/supabase-server';
import {
  DocwalletError,
  downloadDocwalletRealSignedPdf,
  getDocwalletSignatureEvidence,
  getDocwalletSignatureRequest,
} from '@/lib/docwallet';
import { sendPrescriptionReadyEmail } from '@/lib/email';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function logEvent(
  admin: ReturnType<typeof getSupabaseAdmin>,
  row: { receita_id: number; request_id: string | null; event_type: string; payload: Record<string, unknown> },
) {
  try {
    await admin.from('docwallet_signature_events').insert(row);
  } catch (e) {
    console.error('[docwallet-status] falha ao gravar evento de auditoria', e);
  }
}

async function finalizeSigned(
  admin: ReturnType<typeof getSupabaseAdmin>,
  receita: { id: number; medico_id: string; paciente_id: string; docwallet_request_id: string; docwallet_pdf_path: string | null },
) {
  const { evidence } = await getDocwalletSignatureEvidence(receita.docwallet_request_id);
  const req = evidence.signature_request as {
    status?: string;
    content_hash_sha256?: string;
    final_hash_sha256?: string;
    completed_at?: string;
  };
  const parties = (evidence.parties || []) as Record<string, unknown>[];
  const signedParty = parties.find((p) => p.status === 'signed') || parties[0] || {};
  const signedAt = (signedParty.signed_at as string | undefined)
    || (req.completed_at as string | undefined)
    || new Date().toISOString();

  const pdfPath = receita.docwallet_pdf_path || `${receita.paciente_id}/receita_${receita.id}.pdf`;

  // PDF final assinado sobre o documento real: original + evidências.
  // Falha aqui não derruba a finalização — o original já está no bucket
  // e o evidence JSON continua sendo a prova completa.
  let finalPdfFromDocwallet = false;
  try {
    const finalPdf = await downloadDocwalletRealSignedPdf(receita.docwallet_request_id);
    if (finalPdf && finalPdf.length > 0) {
      const { error: finalUploadErr } = await admin.storage
        .from('prescriptions')
        .upload(pdfPath, finalPdf, { contentType: 'application/pdf', upsert: true });
      if (finalUploadErr) throw finalUploadErr;
      finalPdfFromDocwallet = true;
    }
  } catch (e) {
    console.error('[docwallet-status] PDF final real não baixado; mantendo original', e);
  }

  const { data: signedUrlData } = await admin.storage
    .from('prescriptions')
    .createSignedUrl(pdfPath, 60 * 60 * 24 * 7);

  const now = new Date().toISOString();
  const { error: updateError } = await admin
    .from('receitas')
    .update({
      status: 'assinada',
      pdf_final_path: pdfPath,
      pdf_assinado_url: signedUrlData?.signedUrl || null,
      assinado_em: signedAt,
      docwallet_final_hash: (req.final_hash_sha256 as string | undefined) || null,
    })
    .eq('id', receita.id);
  if (updateError) throw new Error(`Falha ao atualizar receita: ${updateError.message}`);

  const { data: prof } = await admin
    .from('professionals')
    .select('full_name, specialty, professional_register, register_state')
    .eq('id', receita.medico_id)
    .single();
  const { data: pacienteProfile } = await admin
    .from('profiles')
    .select('full_name')
    .eq('id', receita.paciente_id)
    .single();
  const { data: pacienteAuth } = await admin.auth.admin.getUserById(receita.paciente_id);

  const title = `Receita — Dr(a). ${prof?.full_name || 'Profissional'}`;
  const content =
    `Receita digital emitida em ${new Date(now).toLocaleString('pt-BR')}. ` +
    'Assinada eletronicamente via DocWallet (evidências: CPF, verificação por e-mail, registro de IP e dispositivo). ' +
    'Não é assinatura qualificada ICP-Brasil — receitas de controlados usam ClickSign. ' +
    (prof?.specialty ? `Especialidade: ${prof.specialty}. ` : '') +
    `CRM/${prof?.register_state} ${prof?.professional_register}.`;

  await admin.from('received_documents').insert({
    patient_id: receita.paciente_id,
    professional_id: receita.medico_id,
    document_type: 'receita',
    title,
    content,
    file_url: signedUrlData?.signedUrl || null,
    sent_at: now,
    digital_signature: {
      provider: 'DocWallet',
      request_id: receita.docwallet_request_id,
      content_hash: req.content_hash_sha256 || null,
      final_hash: req.final_hash_sha256 || null,
      evidence_version: evidence.evidence_version || null,
      signed_at: signedAt,
      crm: prof?.professional_register,
      uf: prof?.register_state,
    },
  });

  await admin.from('notifications').insert({
    user_id: receita.paciente_id,
    type: 'document_received',
    title,
    body: `Dr(a). ${prof?.full_name || 'Profissional'} enviou uma receita.`,
    link: `/documents`,
    read: false,
  });

  if (pacienteAuth?.user?.email && signedUrlData?.signedUrl) {
    try {
      await sendPrescriptionReadyEmail({
        to: pacienteAuth.user.email,
        patientName: pacienteProfile?.full_name || pacienteAuth.user.email,
        professionalName: prof?.full_name || 'Profissional',
        specialty: prof?.specialty || null,
        documentType: 'receita',
        pdfUrl: signedUrlData.signedUrl,
        healthwalletAppUrl: process.env.HEALTHWALLET_APP_URL || 'https://app.healthwallet.pro',
      });
      await admin
        .from('receitas')
        .update({ enviado_paciente_em: now })
        .eq('id', receita.id);
    } catch (emailErr) {
      console.error('[docwallet-status] email falhou (não-bloqueante):', emailErr);
    }
  }

  await logEvent(admin, {
    receita_id: receita.id,
    request_id: receita.docwallet_request_id,
    event_type: 'completed',
    payload: {
      provider: 'docwallet',
      evidence_version: evidence.evidence_version,
      content_hash: req.content_hash_sha256,
      final_hash: req.final_hash_sha256,
      signed_at: signedAt,
      final_pdf_from_docwallet: finalPdfFromDocwallet,
      // A evidência COMPLETA (CPF/IP/geo/fingerprint) fica no DocWallet;
      // aqui guardamos só o resumo. O evidence pode ser reconsultado
      // pelo request_id enquanto o backend DocWallet o retiver.
    },
  });

  return { signedAt, finalHash: req.final_hash_sha256 || null };
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id: receitaIdParam } = await params;
    const receitaId = Number(receitaIdParam);
    if (!Number.isFinite(receitaId)) {
      return NextResponse.json({ error: 'ID de receita inválido' }, { status: 400 });
    }

    const professional = await getProfessionalFromSession();
    if (!professional) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const admin = getSupabaseAdmin();
    const { data: receita, error } = await admin
      .from('receitas')
      .select('id, medico_id, paciente_id, status, signature_provider, docwallet_request_id, docwallet_pdf_path, docwallet_sign_url, assinado_em')
      .eq('id', receitaId)
      .eq('medico_id', professional.id)
      .single();

    if (error || !receita) {
      return NextResponse.json({ error: 'Receita não encontrada' }, { status: 404 });
    }
    if (receita.status === 'assinada') {
      return NextResponse.json({
        ok: true,
        receitaId: receita.id,
        status: 'assinada',
        provider: receita.signature_provider || 'docwallet',
        alreadySigned: true,
        assinadoEm: receita.assinado_em,
      });
    }
    if (!receita.docwallet_request_id) {
      return NextResponse.json(
        { error: 'Receita sem assinatura DocWallet (sem docwallet_request_id).' },
        { status: 409 },
      );
    }
    if (receita.status !== 'aguardando_assinatura') {
      return NextResponse.json(
        { error: `Receita não está aguardando assinatura (status atual: ${receita.status})` },
        { status: 409 },
      );
    }

    let dwRequest;
    try {
      dwRequest = await getDocwalletSignatureRequest(receita.docwallet_request_id);
    } catch (err) {
      if (err instanceof DocwalletError) {
        console.error('[docwallet-status] DocWallet falhou', err.status, err.body);
        return NextResponse.json(
          { error: `DocWallet indisponível: ${err.message}`, code: 'docwallet_unavailable' },
          { status: 502 },
        );
      }
      throw err;
    }

    const dwStatus = String(dwRequest.status || 'pending').toLowerCase();
    const signedCount = dwRequest.signed_count ?? 0;
    const totalParties = dwRequest.total_parties ?? dwRequest.parties?.length ?? 0;

    await logEvent(admin, {
      receita_id: receita.id,
      request_id: receita.docwallet_request_id,
      event_type: 'status_check',
      payload: { dw_status: dwStatus, signed_count: signedCount, total_parties: totalParties },
    });

    if (dwStatus === 'completed' || (totalParties > 0 && signedCount >= totalParties)) {
      const fin = await finalizeSigned(admin, {
        id: receita.id,
        medico_id: receita.medico_id,
        paciente_id: receita.paciente_id,
        docwallet_request_id: receita.docwallet_request_id,
        docwallet_pdf_path: receita.docwallet_pdf_path,
      });
      return NextResponse.json({
        ok: true,
        receitaId: receita.id,
        status: 'assinada',
        provider: 'docwallet',
        docwalletStatus: dwStatus,
        signedAt: fin.signedAt,
        finalHash: fin.finalHash,
      });
    }

    if (dwStatus === 'canceled' || dwStatus === 'cancelled') {
      await admin.from('receitas').update({ status: 'cancelada' }).eq('id', receita.id);
      await logEvent(admin, {
        receita_id: receita.id,
        request_id: receita.docwallet_request_id,
        event_type: 'canceled',
        payload: { dw_status: dwStatus },
      });
      return NextResponse.json({
        ok: true,
        receitaId: receita.id,
        status: 'cancelada',
        provider: 'docwallet',
        docwalletStatus: dwStatus,
      });
    }

    return NextResponse.json({
      ok: true,
      receitaId: receita.id,
      status: 'aguardando_assinatura',
      provider: 'docwallet',
      docwalletStatus: dwStatus,
      signedCount,
      totalParties,
      progressPercent: dwRequest.progress_percent ?? 0,
      signUrl: receita.docwallet_sign_url,
    });
  } catch (err) {
    console.error('[prescriptions/docwallet-status]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro interno' },
      { status: 500 },
    );
  }
}
