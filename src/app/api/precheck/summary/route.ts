import { NextRequest, NextResponse } from 'next/server'
import { loadOwnedSubmission, PRECHECK_EXAMS_BUCKET, type PrecheckExamFile } from '@/lib/server/precheck'
import { openaiJson } from '@/lib/server/openaiJson'

export const maxDuration = 26

// Resumo da pré-consulta em duas etapas, para caber no tempo de uma função:
// 1) step=extract: lê UM exame (PDF ou imagem) e extrai os resultados;
// 2) step=summarize: junta o relato do paciente e as extrações num resumo de 1 página.
// A IA organiza informação para o profissional; não diagnostica nem sugere conduta.

const nullableString = { type: ['string', 'null'] }

const extractionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['document_type', 'document_date', 'issuer', 'legibility', 'results', 'other_findings'],
  properties: {
    document_type: { type: 'string', description: 'Ex.: hemograma, perfil lipídico, laudo de imagem, receita' },
    document_date: { ...nullableString, description: 'Data da coleta ou do laudo, AAAA-MM-DD' },
    issuer: { ...nullableString, description: 'Laboratório ou serviço que emitiu' },
    legibility: { type: 'string', enum: ['boa', 'parcial', 'ruim'] },
    results: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'value', 'unit', 'reference_range', 'flag', 'page'],
        properties: {
          name: { type: 'string' },
          value: { type: 'string', description: 'Exatamente como impresso' },
          unit: nullableString,
          reference_range: { ...nullableString, description: 'Faixa de referência impressa no próprio laudo' },
          flag: {
            type: 'string',
            enum: ['acima', 'abaixo', 'dentro', 'sem_referencia'],
            description: 'Comparação do valor com a referência impressa; sem_referencia se não houver',
          },
          page: { type: ['integer', 'null'] },
        },
      },
    },
    other_findings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Conclusões textuais do laudo, copiadas de forma literal e curta',
    },
  },
}

const summarySchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'chief_complaint',
    'patient_report',
    'medications',
    'allergies',
    'out_of_range',
    'exams_overview',
    'topics_to_discuss',
    'missing_information',
  ],
  properties: {
    chief_complaint: { type: 'string', description: 'Motivo da consulta em uma frase, nas palavras do paciente' },
    patient_report: { type: 'string', description: 'Relato do paciente em até 3 frases, sem interpretar' },
    medications: { type: 'array', items: { type: 'string' } },
    allergies: { type: 'array', items: { type: 'string' } },
    out_of_range: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['exam', 'value', 'reference', 'direction', 'date', 'source_file'],
        properties: {
          exam: { type: 'string' },
          value: { type: 'string' },
          reference: nullableString,
          direction: { type: 'string', enum: ['acima', 'abaixo'] },
          date: nullableString,
          source_file: { type: 'string' },
        },
      },
    },
    exams_overview: { type: 'string', description: 'Quais exames vieram, de quando e de onde, em até 2 frases' },
    topics_to_discuss: {
      type: 'array',
      items: { type: 'string' },
      description: 'Pontos que o paciente trouxe ou que os exames mostram, para conversar na consulta. Sem diagnóstico nem conduta.',
    },
    missing_information: {
      type: 'array',
      items: { type: 'string' },
      description: 'O que faltou ou ficou ilegível',
    },
  },
}

const SYSTEM_EXTRACT =
  'Você extrai dados de exames de saúde para um profissional de saúde revisar. Copie valores, unidades e faixas de referência exatamente como impressos. Não invente nada: se um campo não estiver no documento, use null. Não interprete clinicamente nem sugira diagnóstico.'

const SYSTEM_SUMMARY =
  'Você prepara um resumo de pré-consulta de uma página para um profissional de saúde. Use somente o relato do paciente e as extrações fornecidas; nunca acrescente informação. Não diagnostique, não sugira tratamento nem conduta. Escreva em português do Brasil, frases curtas. Em out_of_range, inclua apenas resultados marcados como acima ou abaixo da referência impressa.'

async function extractFile(owned: any, files: PrecheckExamFile[], index: number) {
  const file = files[index]
  if (!file) return NextResponse.json({ error: 'Arquivo não encontrado.' }, { status: 404 })

  const { data: blob, error } = await owned.supabase.storage.from(PRECHECK_EXAMS_BUCKET).download(file.path)
  if (error || !blob) return NextResponse.json({ error: 'Não foi possível ler o arquivo.' }, { status: 500 })
  const base64 = Buffer.from(await blob.arrayBuffer()).toString('base64')
  const dataUrl = `data:${file.type};base64,${base64}`
  const part =
    file.type === 'application/pdf'
      ? { type: 'input_file', filename: file.name || 'exame.pdf', file_data: dataUrl }
      : { type: 'input_image', image_url: dataUrl, detail: 'high' }

  const next = [...files]
  try {
    const extraction = await openaiJson({
      name: 'exam_extraction',
      schema: extractionSchema,
      system: SYSTEM_EXTRACT,
      content: [{ type: 'input_text', text: `Arquivo: ${file.name}` }, part],
    })
    next[index] = { ...file, extraction, extracted_at: new Date().toISOString(), extraction_error: null }
  } catch (caught: any) {
    next[index] = { ...file, extraction_error: String(caught?.message || 'Falha na leitura').slice(0, 200) }
  }

  await owned.supabase
    .from('patient_precheck_submissions')
    .update({ exam_files: next, ai_summary_status: 'extracting', updated_at: new Date().toISOString() })
    .eq('id', owned.submission.id)

  return NextResponse.json({ file: next[index] })
}

async function summarize(owned: any, files: PrecheckExamFile[]) {
  const s = owned.submission
  const exams = files.map((file) => ({
    source_file: file.name,
    extraction: file.extraction || null,
    unreadable: !file.extraction,
  }))
  const input = {
    reason: s.reason || null,
    symptoms: s.symptoms || null,
    current_medications: s.current_medications || null,
    allergies: s.allergies || null,
    relevant_history: s.relevant_history || null,
    patient_birth_date: s.patient_birth_date || null,
    specialty: s.specialty || null,
    exams,
  }

  try {
    const summary = await openaiJson({
      name: 'precheck_summary',
      schema: summarySchema,
      system: SYSTEM_SUMMARY,
      content: [{ type: 'input_text', text: JSON.stringify(input) }],
    })
    const now = new Date().toISOString()
    await owned.supabase
      .from('patient_precheck_submissions')
      .update({ ai_summary: summary, ai_summary_status: 'ready', ai_summary_at: now, updated_at: now })
      .eq('id', s.id)
    await owned.supabase.from('patient_precheck_events').insert({
      link_id: s.link_id,
      submission_id: s.id,
      professional_user_id: owned.userId,
      actor_user_id: owned.userId,
      event_type: 'ai_summary_generated',
      description: 'Resumo de pré-consulta gerado por IA para revisão do profissional.',
      metadata: { files: files.length, model: process.env.OPENAI_PRECHECK_MODEL || 'gpt-4.1-mini' },
    }).then(() => undefined, () => undefined)
    return NextResponse.json({ summary, generatedAt: now })
  } catch (caught: any) {
    await owned.supabase
      .from('patient_precheck_submissions')
      .update({ ai_summary_status: 'error' })
      .eq('id', s.id)
    return NextResponse.json({ error: 'Não foi possível gerar o resumo agora. Tente novamente.' }, { status: 502 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}))
    const owned = await loadOwnedSubmission(req, String(body.submissionId || ''))
    if ('error' in owned) return NextResponse.json({ error: owned.error }, { status: owned.status })

    const files: PrecheckExamFile[] = Array.isArray(owned.submission.exam_files) ? owned.submission.exam_files : []
    if (!owned.submission.consent_exam_ai) {
      return NextResponse.json({ error: 'O paciente não autorizou o resumo por IA nesta pré-consulta.' }, { status: 403 })
    }

    if (body.step === 'extract') return await extractFile(owned, files, Number(body.fileIndex))
    if (body.step === 'summarize') return await summarize(owned, files)
    return NextResponse.json({ error: 'Etapa inválida.' }, { status: 400 })
  } catch {
    return NextResponse.json({ error: 'Erro ao gerar o resumo.' }, { status: 500 })
  }
}
