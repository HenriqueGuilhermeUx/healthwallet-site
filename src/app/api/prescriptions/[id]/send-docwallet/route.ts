/**
 * POST /api/prescriptions/[id]/send-docwallet
 *
 * Envia a receita para assinatura ELETRÔNICA via DocWallet (mesma API do
 * app DocWallet — backend docwallet-backend.onrender.com). Espelha o fluxo
 * de POST /api/prescriptions/[id]/send (ClickSign), com 3 diferenças:
 *
 *   1) O DocWallet assina CONTEÚDO EM TEXTO (contract_content), não PDF.
 *      Geramos o mesmo PDF da rota ClickSign (documento que o paciente vê),
 *      calculamos o SHA-256 dele e o embutimos no texto canônico — o texto
 *      assinado fica criptograficamente amarrado ao PDF.
 *   2) O signatário assina no link público do DocWallet
 *      (https://docwallet.netlify.app/sign/<code>), com evidências
 *      (CPF, OTP por e-mail, desenho, geolocalização, fingerprint).
 *      NÃO há PDF carimbado de volta: a prova é o evidence JSON do
 *      DocWallet (content_hash + final_hash + eventos), guardado em
 *      docwallet_signature_events e resumido em received_documents.
 *   3) CONTROLADOS NÃO PASSAM POR AQUI: receita com tarja preta ou
 *      tipo_receita de controle especial exige assinatura QUALIFICADA
 *      ICP-Brasil (Portaria 344/98 + RDC 1.000/2025 / SNCR). O ICP do
 *      DocWallet ESTÁ habilitado em produção via Lacuna (verificado ao
 *      vivo em 08/12/2026), mas o adaptador ICP regenera um PDF de texto
 *      puro — não assina o PDF enviado da receita — e não há integração
 *      SNCR (ver docs/DOCWALLET_ASSINATURA.md). Nesses casos a rota
 *      responde 409 e o médico usa o fluxo ClickSign existente.
 *
 * Pré-condição: igual à rota ClickSign — receita do médico logado,
 * status = 'rascunho', CRM verificado, ao menos 1 item.
 *
 * Efeitos: cria o request no DocWallet, sobe o PDF (ainda não assinado) para
 * o bucket `prescriptions` (mesmo path do webhook ClickSign), atualiza a
 * receita (status aguardando_assinatura + colunas docwallet_*) e grava o
 * evento de auditoria. A finalização acontece em
 * POST /api/prescriptions/[id]/docwallet-status quando o status DocWallet
 * vira 'completed'.
 */

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin, getProfessionalFromSession } from '@/lib/supabase-server';
import {
  DocwalletError,
  buildDocwalletSignUrl,
  createDocwalletSignatureRequest,
} from '@/lib/docwallet';
import { renderReceitaPdf } from '@/lib/pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RECEITA_SELECT = `
  id, medico_id, paciente_id, tipo, data_emissao, texto_cabecalho, texto_rodape, status,
  cid_principal_id, cid_secundario_id,
  receita_itens (
    id, posologia, quantidade, duracao_dias, via_administracao, observacoes, ordem, medicamento_id,
    medicamento:medicamentos (
      registro_ms, nome_comercial, concentracao, tarja, tipo_receita, regime_controlado,
      principio_ativo:principios_ativos ( nome ),
      laboratorio:laboratorios ( nome ),
      forma_farmaceutica:formas_farmaceuticas ( descricao )
    )
  ),
  cid_principal:cids!receitas_cid_principal_id_fkey ( codigo, descricao )
`;

type ReceitaItemRow = {
  ordem?: number | null;
  posologia: string;
  quantidade: number | null;
  duracao_dias: number | null;
  via_administracao: string | null;
  observacoes: string | null;
  medicamento?: {
    nome_comercial?: string;
    principio_ativo?: { nome?: string } | null;
    concentracao?: string | null;
    forma_farmaceutica?: { descricao?: string } | null;
    laboratorio?: { nome?: string } | null;
    tarja?: string | null;
    registro_ms?: string | null;
    tipo_receita?: string | null;
    regime_controlado?: boolean | null;
  } | null;
};

/**
 * Controlado (Portaria 344/98) exige assinatura qualificada ICP-Brasil +
 * SNCR. O ICP do DocWallet está habilitado em produção, mas o adaptador
 * regenera um PDF de texto (não assina o PDF enviado) e não há SNCR —
 * por isso bloqueamos aqui e o médico usa o fluxo ClickSign.
 *
 * DECISÃO DE SEGURANÇA (fail-safe, 08/12/2026): a checagem NÃO depende
 * só de "preta"/"control", porque o catálogo não tem lista canônica de
 * valores (só `sem_tarja` é confirmado em MedicationAutocomplete.tsx).
 * Regras, nesta ordem, por item:
 *   1) `regime_controlado = true` (coluna BOOLEAN de `medicamentos`) →
 *      bloqueia. É o sinal mais confiável do catálogo.
 *   2) tarja/tipo com marcador de controle → bloqueia: preta/preto,
 *      control*, psicotro*, entorpec*, anabol*, 344, especial,
 *      tarja_preta, controle_especial, e listas da Portaria 344
 *      (A1/A2/A3/B1/B2/C1–C5) como tipo_receita exato.
 *   3) tarja/tipo com valor DESCONHECIDO (fora da lista segura abaixo)
 *      → bloqueia. Um valor novo no catálogo não pode escorregar para
 *      o DocWallet por acidente; o médico ainda assina via ClickSign.
 *   4) tarja E tipo ausentes (nulos/vazios) sem nenhum outro sinal
 *      (`regime_controlado` nulo) → bloqueia como não classificável.
 *      Exceção: `regime_controlado = false` explícito classifica o item
 *      como não controlado mesmo sem tarja/tipo preenchidos.
 * Lista segura (libera): tarja sem_tarja / vermelha / amarela (com ou
 * sem o prefixo "tarja_"); tipo comum / simples / branca /
 * antimicrobiano / antibiotico (com retenção, sem bloqueio — a Lei
 * 14.063/2020 aceita assinatura eletrônica avançada para antimicrobiano).
 * Receita comum sem tarja (`sem_tarja`) NÃO é bloqueada. O bloqueio
 * nunca é beco sem saída: a resposta é 409 orientando o ClickSign.
 * TODO do Henrique (2 min, antes do merge): rodar
 * `select distinct tarja, tipo_receita, regime_controlado from
 * medicamentos` e conferir se algum valor legítimo cai no bloqueio
 * indevido — se cair, basta acrescentá-lo à lista segura abaixo.
 */
function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

const TARJA_SEGURA = new Set(['sem tarja', 'tarja vermelha', 'vermelha', 'tarja amarela', 'amarela']);
const TIPO_SEGURO = new Set([
  'comum',
  'receita comum',
  'simples',
  'branca',
  'receita branca',
  'antimicrobiano',
  'antimicrobianos',
  'antibiotico',
  'antibioticos',
  'com retencao',
  'retencao',
]);
const MARCADORES_CONTROLE = [
  'preta',
  'preto',
  'control',
  'psicotro',
  'entorpec',
  'anabol',
  '344',
  'especial',
  'restrit',
  'tarja preta',
];
const TIPOS_PORTARIA_344 = new Set(['a1', 'a2', 'a3', 'b1', 'b2', 'c1', 'c2', 'c3', 'c4', 'c5']);

function requiresQualifiedSignature(
  itens: ReceitaItemRow[],
): { required: boolean; reason: string | null; detail?: Record<string, unknown> } {
  for (const it of itens) {
    const med = it.medicamento;
    const nome = med?.nome_comercial || 'medicamento';
    const tarjaRaw = med?.tarja ?? null;
    const tipoRaw = med?.tipo_receita ?? null;
    const tarja = normalize(tarjaRaw);
    const tipo = normalize(tipoRaw);
    const regime = med?.regime_controlado ?? null;
    const detail = { medicamento: nome, tarja: tarjaRaw, tipo_receita: tipoRaw, regime_controlado: regime };

    if (!med) {
      return { required: true, reason: `${nome}: medicamento sem cadastro no catálogo (não classificável)`, detail };
    }
    if (regime === true) {
      return { required: true, reason: `${nome}: regime_controlado`, detail };
    }
    const texto = `${tarja} ${tipo}`;
    if (MARCADORES_CONTROLE.some((m) => texto.includes(m)) || TIPOS_PORTARIA_344.has(tipo)) {
      return { required: true, reason: `${nome}: tarja "${tarjaRaw}" / tipo_receita "${tipoRaw}"`, detail };
    }
    const tarjaSegura = tarja === '' || TARJA_SEGURA.has(tarja);
    const tipoSeguro = tipo === '' || TIPO_SEGURO.has(tipo);
    if (!tarjaSegura || !tipoSeguro) {
      const qual = !tarjaSegura ? `tarja "${tarjaRaw}"` : `tipo_receita "${tipoRaw}"`;
      return { required: true, reason: `${nome}: valor desconhecido ${qual} (não está na lista segura)`, detail };
    }
    if (tarja === '' && tipo === '' && regime !== false) {
      return { required: true, reason: `${nome}: tarja e tipo_receita ausentes e regime_controlado não informado (não classificável)`, detail };
    }
  }
  return { required: false, reason: null };
}

function buildContractText(input: {
  receitaId: number;
  tipo: string;
  dataEmissao: string;
  textoCabecalho: string | null;
  textoRodape: string | null;
  cid: { codigo: string; descricao: string } | null;
  profissional: { full_name: string; professional_register: string; register_state: string; specialty: string | null };
  paciente: { full_name: string };
  itens: ReceitaItemRow[];
  pdfSha256: string;
}): string {
  const lines: string[] = [];
  lines.push(`RECEITA DIGITAL — MyDataMed / Health Wallet`);
  lines.push(`Receita nº ${input.receitaId} — tipo: ${input.tipo} — emissão: ${input.dataEmissao}`);
  lines.push('');
  lines.push(`MÉDICO: ${input.profissional.full_name} — CRM/${input.profissional.register_state} ${input.profissional.professional_register}${input.profissional.specialty ? ` — ${input.profissional.specialty}` : ''}`);
  lines.push(`PACIENTE: ${input.paciente.full_name}`);
  if (input.cid) lines.push(`CID: ${input.cid.codigo} — ${input.cid.descricao}`);
  if (input.textoCabecalho) lines.push('', input.textoCabecalho);
  lines.push('', 'MEDICAMENTOS:');
  input.itens.forEach((it, idx) => {
    const med = it.medicamento;
    const nome = med?.nome_comercial || 'Medicamento';
    const principio = med?.principio_ativo?.nome ? ` (${med.principio_ativo.nome})` : '';
    const conc = med?.concentracao ? ` ${med.concentracao}` : '';
    const forma = med?.forma_farmaceutica?.descricao ? ` — ${med.forma_farmaceutica.descricao}` : '';
    lines.push(`${idx + 1}. ${nome}${principio}${conc}${forma}`);
    lines.push(`   Posologia: ${it.posologia}`);
    if (it.quantidade) lines.push(`   Quantidade: ${it.quantidade}`);
    if (it.duracao_dias) lines.push(`   Duração: ${it.duracao_dias} dias`);
    if (it.via_administracao) lines.push(`   Via: ${it.via_administracao}`);
    if (it.observacoes) lines.push(`   Obs.: ${it.observacoes}`);
  });
  if (input.textoRodape) lines.push('', input.textoRodape);
  lines.push('');
  lines.push(`PDF DA RECEITA (SHA-256): ${input.pdfSha256}`);
  lines.push(
    'Este texto é a representação canônica da receita em PDF identificada pelo hash acima. ' +
      'A assinatura eletrônica DocWallet aplica-se a este texto e ao PDF correspondente.',
  );
  return lines.join('\n');
}

async function logEvent(
  admin: ReturnType<typeof getSupabaseAdmin>,
  row: { receita_id: number; request_id: string | null; event_type: string; payload: Record<string, unknown> },
) {
  try {
    await admin.from('docwallet_signature_events').insert(row);
  } catch (e) {
    // Auditoria não pode derrubar o fluxo principal; só loga.
    console.error('[send-docwallet] falha ao gravar evento de auditoria', e);
  }
}

export async function POST(
  request: NextRequest,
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
    if (professional.professional_type !== 'medico') {
      return NextResponse.json(
        { error: 'Apenas médicos podem emitir receitas digitais no momento.' },
        { status: 403 },
      );
    }
    if (!professional.crm_verified_at) {
      return NextResponse.json(
        { error: 'CRM não validado. Chame POST /api/crm/validate antes de enviar receitas.' },
        { status: 409 },
      );
    }

    const admin = getSupabaseAdmin();

    // 1) Carregar receita (mesmo select da rota ClickSign)
    const { data: receita, error: receitaError } = await admin
      .from('receitas')
      .select(RECEITA_SELECT)
      .eq('id', receitaId)
      .eq('medico_id', professional.id)
      .single();

    if (receitaError || !receita) {
      return NextResponse.json(
        { error: 'Receita não encontrada ou não pertence a este profissional' },
        { status: 404 },
      );
    }
    if (receita.status !== 'rascunho') {
      return NextResponse.json(
        { error: `Receita não está em rascunho (status atual: ${receita.status})` },
        { status: 409 },
      );
    }
    const itens = ((receita.receita_itens as unknown as ReceitaItemRow[]) || [])
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
    if (itens.length === 0) {
      return NextResponse.json(
        { error: 'Receita sem itens — adicione ao menos um medicamento antes de enviar.' },
        { status: 400 },
      );
    }

    // 2) Bloqueio de controlado: exige ICP-Brasil qualificada + SNCR (ClickSign)
    const controlled = requiresQualifiedSignature(itens);
    if (controlled.required) {
      // Registra o bloqueio para auditoria (não derruba o fluxo se a
      // tabela ainda não existir — logEvent só faz console.error).
      await logEvent(admin, {
        receita_id: receita.id,
        request_id: null,
        event_type: 'blocked_controlled',
        payload: { provider: 'docwallet', reason: controlled.reason, ...(controlled.detail ?? {}), medico_id: professional.id },
      });
      console.warn('[send-docwallet] bloqueio de controlado', controlled.reason, controlled.detail);
      return NextResponse.json(
        {
          error:
            `Receita com medicamento controlado (${controlled.reason}) exige assinatura qualificada ` +
            'ICP-Brasil (Portaria 344/98 + SNCR). O ICP do DocWallet está habilitado, mas o adaptador ' +
            'regenera um PDF de texto e não há integração SNCR — use o fluxo ClickSign para esta receita.',
          code: 'requires_qualified_signature',
          useClicksign: true,
        },
        { status: 409 },
      );
    }

    // 3) Dados do paciente + e-mail do médico (signatário no DocWallet)
    const { data: pacienteProfile } = await admin
      .from('profiles')
      .select('full_name, cpf, birth_date, email')
      .eq('id', receita.paciente_id)
      .single();
    const { data: pacienteAuth } = await admin.auth.admin.getUserById(receita.paciente_id);
    const { data: medicoAuth } = await admin.auth.admin.getUserById(professional.user_id);

    const paciente = {
      full_name: pacienteProfile?.full_name || pacienteAuth?.user?.email?.split('@')[0] || 'Paciente',
      cpf: pacienteProfile?.cpf || null,
      birth_date: pacienteProfile?.birth_date || null,
    };
    const medicoEmail = medicoAuth?.user?.email;
    if (!medicoEmail) {
      return NextResponse.json(
        { error: 'E-mail do médico não encontrado — necessário para a assinatura DocWallet.' },
        { status: 409 },
      );
    }

    // 4) Gerar o PDF (mesmo da rota ClickSign) e o hash que amarra texto ↔ PDF
    const itensNormalizados = (receita.receita_itens as unknown as ReceitaItemRow[])
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((it) => ({
        posologia: it.posologia,
        quantidade: it.quantidade,
        duracao_dias: it.duracao_dias,
        via_administracao: it.via_administracao,
        observacoes: it.observacoes,
        medicamento: {
          nome_comercial: it.medicamento?.nome_comercial || 'Medicamento',
          principio_ativo: it.medicamento?.principio_ativo?.nome || null,
          concentracao: it.medicamento?.concentracao || null,
          forma_farmaceutica: it.medicamento?.forma_farmaceutica?.descricao || null,
          laboratorio: it.medicamento?.laboratorio?.nome || null,
          tarja: it.medicamento?.tarja || null,
          registro_ms: it.medicamento?.registro_ms || null,
        },
      }));

    const pdfBuffer = await renderReceitaPdf({
      id: receita.id,
      tipo: receita.tipo,
      data_emissao: receita.data_emissao,
      texto_cabecalho: receita.texto_cabecalho,
      texto_rodape: receita.texto_rodape,
      cid_principal: receita.cid_principal
        ? { codigo: (receita.cid_principal as unknown as { codigo: string }).codigo, descricao: (receita.cid_principal as unknown as { descricao: string }).descricao }
        : null,
      profissional: {
        full_name: professional.full_name,
        professional_register: professional.professional_register,
        register_state: professional.register_state,
        specialty: professional.specialty,
        crm_verified_data: (professional as unknown as { crm_verified_data?: { fullName?: string } | null }).crm_verified_data,
      },
      paciente,
      itens: itensNormalizados,
    });
    const pdfSha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

    // 5) Criar o request no DocWallet (parte signatária = o médico)
    let dwRequest;
    try {
      dwRequest = await createDocwalletSignatureRequest({
        title: `Receita #${receita.id} — Dr(a). ${professional.full_name}`,
        contractContent: buildContractText({
          receitaId: receita.id,
          tipo: receita.tipo,
          dataEmissao: receita.data_emissao,
          textoCabecalho: receita.texto_cabecalho,
          textoRodape: receita.texto_rodape,
          cid: receita.cid_principal
            ? { codigo: (receita.cid_principal as unknown as { codigo: string }).codigo, descricao: (receita.cid_principal as unknown as { descricao: string }).descricao }
            : null,
          profissional: {
            full_name: professional.full_name,
            professional_register: professional.professional_register,
            register_state: professional.register_state,
            specialty: professional.specialty,
          },
          paciente,
          itens,
          pdfSha256,
        }),
        parties: [{ name: professional.full_name, email: medicoEmail }],
      });
    } catch (err) {
      if (err instanceof DocwalletError) {
        console.error('[send-docwallet] DocWallet falhou', err.status, err.body);
        return NextResponse.json(
          { error: `DocWallet indisponível: ${err.message}`, code: 'docwallet_unavailable' },
          { status: 502 },
        );
      }
      throw err;
    }

    const party = dwRequest.parties?.[0];
    if (!party?.code) {
      return NextResponse.json(
        { error: 'DocWallet não devolveu o código de assinatura.', code: 'docwallet_bad_response' },
        { status: 502 },
      );
    }
    const signUrl = buildDocwalletSignUrl(party.code);

    // 6) Subir o PDF (ainda sem assinatura) para o bucket — mesmo path do webhook ClickSign.
    //    Na finalização, este arquivo vira o pdf_final_path da receita.
    const pdfPath = `${receita.paciente_id}/receita_${receita.id}.pdf`;
    const { error: uploadErr } = await admin.storage
      .from('prescriptions')
      .upload(pdfPath, pdfBuffer, { contentType: 'application/pdf', upsert: true });
    if (uploadErr) {
      console.error('[send-docwallet] Storage upload falhou', uploadErr);
      return NextResponse.json(
        { error: `Falha ao guardar o PDF: ${uploadErr.message}` },
        { status: 500 },
      );
    }

    // 7) Persistir na receita
    const { error: updateError } = await admin
      .from('receitas')
      .update({
        status: 'aguardando_assinatura',
        signature_provider: 'docwallet',
        docwallet_request_id: dwRequest.id,
        docwallet_party_id: party.id,
        docwallet_party_code: party.code,
        docwallet_sign_url: signUrl,
        docwallet_content_hash: dwRequest.content_hash,
        docwallet_pdf_path: pdfPath,
      })
      .eq('id', receita.id);

    if (updateError) {
      return NextResponse.json(
        { error: `Falha ao atualizar receita: ${updateError.message}` },
        { status: 500 },
      );
    }

    await logEvent(admin, {
      receita_id: receita.id,
      request_id: dwRequest.id,
      event_type: 'request_created',
      payload: {
        provider: 'docwallet',
        title: dwRequest.title,
        content_hash: dwRequest.content_hash,
        pdf_sha256: pdfSha256,
        party_id: party.id,
        medico_id: professional.id,
      },
    });

    return NextResponse.json({
      ok: true,
      receitaId: receita.id,
      status: 'aguardando_assinatura',
      provider: 'docwallet',
      signUrl,
      requestId: dwRequest.id,
      partyCode: party.code,
    });
  } catch (err) {
    console.error('[prescriptions/send-docwallet]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erro interno' },
      { status: 500 },
    );
  }
}
