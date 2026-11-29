'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle,
  ClipboardCheck,
  FileText,
  HeartPulse,
  Paperclip,
  Trash2,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User,
} from 'lucide-react'

const emptyForm = {
  patient_name: '',
  patient_cpf: '',
  patient_birth_date: '',
  patient_phone: '',
  patient_email: '',
  companion_name: '',
  companion_phone: '',
  reason: '',
  symptoms: '',
  current_medications: '',
  allergies: '',
  relevant_history: '',
  administrative_notes: '',
  health_plan_provider: '',
  health_plan_card_number: '',
  health_plan_type: '',
  plan_holder_name: '',
  plan_valid_until: '',
  consent_lgpd: false,
  consent_contact: false,
  consent_plan_data: false,
  consent_exam_ai: false,
}

const EXAM_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
const MAX_EXAM_FILES = 5
const MAX_EXAM_BYTES = 15 * 1024 * 1024

export default function PublicPreAtendimentoPage() {
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [link, setLink] = useState<any>(null)
  const [result, setResult] = useState<any>(null)
  const [form, setForm] = useState<any>(emptyForm)
  const [examFiles, setExamFiles] = useState<any[]>([])
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    const pathToken = window.location.pathname.split('/').filter(Boolean).pop() || ''
    setToken(pathToken)
  }, [])

  useEffect(() => {
    if (token) loadLink(token)
  }, [token])

  const missingPreview = useMemo(() => computeMissingFields(form, link), [form, link])

  async function loadLink(publicToken: string) {
    setLoading(true)
    const response = await fetch('/api/precheck/link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: publicToken }),
    }).catch(() => null)
    const payload = response ? await response.json().catch(() => ({})) : {}
    const data = payload?.link

    if (!response?.ok || !data) {
      setLink(null)
      setLoading(false)
      return
    }

    setLink(data)
    setForm((current: any) => ({ ...current, reason: current.reason || data.default_reason || '' }))

    setLoading(false)
  }

  async function handleExamFiles(list: FileList | null) {
    if (!list || !link) return
    const files = Array.from(list).slice(0, MAX_EXAM_FILES - examFiles.length)
    setUploading(true)
    try {
      for (const file of files) {
        if (!EXAM_TYPES.includes(file.type)) {
          toast.error(`${file.name}: envie PDF, JPG, PNG ou WEBP.`)
          continue
        }
        if (file.size > MAX_EXAM_BYTES) {
          toast.error(`${file.name}: arquivo maior que 15 MB.`)
          continue
        }
        const response = await fetch('/api/precheck/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: link.public_token, contentType: file.type, size: file.size }),
        })
        const json = await response.json().catch(() => ({}))
        if (!response.ok || !json.path) {
          toast.error(json.error || `Não foi possível enviar ${file.name}.`)
          continue
        }
        const { error } = await supabase.storage
          .from('precheck-exams')
          .uploadToSignedUrl(json.path, json.uploadToken, file, { contentType: file.type })
        if (error) {
          toast.error(`Falha ao enviar ${file.name}.`)
          continue
        }
        setExamFiles((current) => [...current, { path: json.path, name: file.name, type: file.type, size: file.size }])
      }
    } finally {
      setUploading(false)
    }
  }

  async function submitForm() {
    if (!link) return
    const missing = computeMissingFields(form, link)
    if (missing.length) {
      toast.error(`Preencha: ${missing.join(', ')}`)
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch('/api/precheck/self-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ public_token: link.public_token, form: normalizePayload(form), exam_files: examFiles }),
      })
      const json = await response.json()
      if (!response.ok) throw new Error(json.error || 'Erro ao enviar check-in')
      setResult(json)
      setSubmitted(true)
      toast.success('Check-in enviado para a recepção')
    } catch (error: any) {
      toast.error(error.message || 'Erro ao enviar check-in')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <main className="min-h-screen bg-slate-950 flex items-center justify-center"><Loader2 className="w-9 h-9 animate-spin text-emerald-400" /></main>
  }

  if (!link) {
    return (
      <main className="min-h-screen bg-slate-950 flex items-center justify-center px-4">
        <section className="max-w-lg rounded-3xl bg-white p-8 text-center shadow-2xl">
          <AlertTriangle className="w-14 h-14 text-amber-600 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900">Check-in indisponível</h1>
          <p className="text-gray-600 mt-2">Este QR Code ou link pode estar fechado, expirado ou ter atingido o limite de envios.</p>
        </section>
      </main>
    )
  }

  if (submitted) {
    return (
      <main className="min-h-screen bg-gradient-to-br from-slate-950 via-emerald-950 to-blue-950 px-4 py-10 flex items-center justify-center">
        <section className="max-w-xl rounded-[2rem] bg-white p-8 text-center shadow-2xl">
          <CheckCircle className="w-16 h-16 text-emerald-600 mx-auto mb-4" />
          <h1 className="text-2xl md:text-3xl font-bold text-gray-900">Check-in realizado</h1>
          <p className="text-gray-600 mt-3">
            Seus dados entraram automaticamente na fila da recepção. Aguarde ser chamado ou procure a equipe apenas se precisar corrigir alguma informação.
          </p>
          <div className="mt-6 rounded-2xl bg-emerald-50 border border-emerald-100 p-4 text-sm text-emerald-900">
            Protocolo interno: {result?.intakeId ? String(result.intakeId).slice(0, 8).toUpperCase() : 'registrado'}.
            Este envio agiliza a chegada, mas a equipe poderá solicitar confirmação de documentos, plano ou dados sensíveis.
          </div>
          <Link href="/" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-white font-semibold hover:bg-slate-800">
            Concluir <ArrowRight className="w-4 h-4" />
          </Link>
        </section>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-950 via-blue-950 to-emerald-950 px-4 py-8">
      <section className="max-w-4xl mx-auto space-y-5">
        <header className="rounded-[2rem] bg-white/10 border border-white/10 p-6 md:p-8 text-white shadow-xl backdrop-blur">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm text-emerald-100 mb-5">
            <Sparkles className="w-4 h-4" /> MyDataMed • Autoatendimento
          </div>
          <h1 className="text-3xl md:text-5xl font-bold leading-tight">{link.title || 'Check-in de recepção'}</h1>
          <p className="text-white/75 mt-4 text-lg max-w-3xl">
            {link.landing_message || 'Preencha seus dados para entrar na fila da recepção sem papelada.'}
          </p>
          <div className="grid md:grid-cols-3 gap-3 mt-6 text-sm">
            <Info icon={Stethoscope} label="Serviço" value={link.specialty || 'Atendimento'} />
            <Info icon={HeartPulse} label="Unidade" value={link.clinic_name || 'MyDataMed'} />
            <Info icon={ShieldCheck} label="Privacidade" value="Consentimento obrigatório" />
          </div>
        </header>

        <section className="rounded-[2rem] bg-white p-5 md:p-7 shadow-2xl space-y-6">
          <div>
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2"><User className="w-5 h-5 text-emerald-700" /> Seus dados</h2>
            <p className="text-sm text-gray-600 mt-1">Preencha no seu celular. A recepção só confere pendências e chama você.</p>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <Field label="Nome completo *" value={form.patient_name} onChange={(v: string) => setForm({ ...form, patient_name: v })} />
            <Field label={`CPF${link.require_cpf ? ' *' : ''}`} value={form.patient_cpf} onChange={(v: string) => setForm({ ...form, patient_cpf: v })} />
            <Field label="Data de nascimento" type="date" value={form.patient_birth_date} onChange={(v: string) => setForm({ ...form, patient_birth_date: v })} />
            <Field label="Telefone/WhatsApp *" value={form.patient_phone} onChange={(v: string) => setForm({ ...form, patient_phone: v })} />
            <Field label="E-mail" type="email" value={form.patient_email} onChange={(v: string) => setForm({ ...form, patient_email: v })} />
            {link.allow_companion_data !== false && <Field label="Nome do acompanhante/responsável" value={form.companion_name} onChange={(v: string) => setForm({ ...form, companion_name: v })} />}
            {link.allow_companion_data !== false && <Field label="Telefone do acompanhante" value={form.companion_phone} onChange={(v: string) => setForm({ ...form, companion_phone: v })} />}
          </div>

          <div className="grid gap-3">
            <Field label="Motivo do atendimento *" value={form.reason} onChange={(v: string) => setForm({ ...form, reason: v })} placeholder="Consulta, retorno, exame, avaliação, procedimento..." />
            <Area label="Sintomas, queixa ou relato principal" value={form.symptoms} onChange={(v: string) => setForm({ ...form, symptoms: v })} />
            <Area label="Medicamentos em uso" value={form.current_medications} onChange={(v: string) => setForm({ ...form, current_medications: v })} />
            <Area label="Alergias" value={form.allergies} onChange={(v: string) => setForm({ ...form, allergies: v })} />
            <Area label="Histórico relevante ou observações" value={form.relevant_history} onChange={(v: string) => setForm({ ...form, relevant_history: v })} />
          </div>

          {link.allow_plan_data !== false && (
            <div className="rounded-3xl border border-blue-100 bg-blue-50 p-4 space-y-3">
              <h2 className="font-bold text-blue-950 flex items-center gap-2"><FileText className="w-5 h-5" /> Plano/carteirinha quando aplicável</h2>
              <div className="grid md:grid-cols-2 gap-3">
                <Field label={`Operadora${link.require_health_plan ? ' *' : ''}`} value={form.health_plan_provider} onChange={(v: string) => setForm({ ...form, health_plan_provider: v })} />
                <Field label={`Número da carteirinha${link.require_health_plan ? ' *' : ''}`} value={form.health_plan_card_number} onChange={(v: string) => setForm({ ...form, health_plan_card_number: v })} />
                <Field label="Tipo/plano" value={form.health_plan_type} onChange={(v: string) => setForm({ ...form, health_plan_type: v })} />
                <Field label="Nome do titular" value={form.plan_holder_name} onChange={(v: string) => setForm({ ...form, plan_holder_name: v })} />
                <Field label="Validade" type="date" value={form.plan_valid_until} onChange={(v: string) => setForm({ ...form, plan_valid_until: v })} />
              </div>
              <Check label="Autorizo o uso dos dados de plano/carteirinha para conferência administrativa do atendimento." checked={form.consent_plan_data} onChange={(v: boolean) => setForm({ ...form, consent_plan_data: v })} />
            </div>
          )}

          <Area label="Observações administrativas" value={form.administrative_notes} onChange={(v: string) => setForm({ ...form, administrative_notes: v })} placeholder="Ex: documento pendente, necessidade de acessibilidade, preferência de contato." />

          <div className="rounded-3xl border border-emerald-100 bg-emerald-50 p-4 space-y-3 text-sm text-emerald-950">
            <h2 className="font-bold flex items-center gap-2"><Paperclip className="w-5 h-5" /> Exames recentes (opcional)</h2>
            <p>Envie fotos ou PDFs de exames dos últimos meses. O profissional recebe tudo organizado antes da consulta. Até {MAX_EXAM_FILES} arquivos de 15 MB.</p>
            {examFiles.length > 0 && (
              <ul className="space-y-2">
                {examFiles.map((file, index) => (
                  <li key={file.path} className="flex items-center justify-between gap-2 rounded-xl bg-white border border-emerald-100 px-3 py-2">
                    <span className="truncate">{file.name}</span>
                    <button type="button" onClick={() => setExamFiles((current) => current.filter((_, i) => i !== index))} className="text-red-700" aria-label={`Remover ${file.name}`}><Trash2 className="w-4 h-4" /></button>
                  </li>
                ))}
              </ul>
            )}
            {examFiles.length < MAX_EXAM_FILES && (
              <label className={`inline-flex items-center gap-2 rounded-xl bg-white border border-emerald-200 px-4 py-2 font-semibold cursor-pointer ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
                {uploading ? 'Enviando...' : 'Adicionar exame'}
                <input type="file" multiple accept={EXAM_TYPES.join(',')} className="hidden" onChange={(e) => { handleExamFiles(e.target.files); e.target.value = '' }} />
              </label>
            )}
            <Check label="Autorizo que minhas respostas e exames sejam lidos por inteligência artificial (OpenAI) apenas para preparar um resumo ao profissional que vai me atender. Não é diagnóstico." checked={form.consent_exam_ai} onChange={(v: boolean) => setForm({ ...form, consent_exam_ai: v })} />
          </div>

          <div className="rounded-3xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-sm text-amber-950">
            <h2 className="font-bold flex items-center gap-2"><Lock className="w-5 h-5" /> Consentimentos</h2>
            <Check label="Autorizo o uso dos dados informados para organização da chegada, finalidade assistencial e administrativa." checked={form.consent_lgpd} onChange={(v: boolean) => setForm({ ...form, consent_lgpd: v })} />
            <Check label="Autorizo contato por telefone, WhatsApp ou e-mail para confirmação do atendimento." checked={form.consent_contact} onChange={(v: boolean) => setForm({ ...form, consent_contact: v })} />
          </div>

          {missingPreview.length > 0 && (
            <div className="rounded-2xl bg-red-50 border border-red-100 p-4 text-sm text-red-800">
              <strong>Antes de enviar, preencha:</strong> {missingPreview.join(', ')}
            </div>
          )}

          <button onClick={submitForm} disabled={submitting || uploading || missingPreview.length > 0} className="w-full rounded-2xl bg-emerald-700 text-white py-4 font-bold disabled:opacity-50 hover:bg-emerald-800 flex items-center justify-center gap-2">
            {submitting ? <><Loader2 className="w-5 h-5 animate-spin" /> Enviando...</> : <><ClipboardCheck className="w-5 h-5" /> Fazer check-in</>}
          </button>

          <p className="text-center text-xs text-gray-500">O autoatendimento reduz fila e papelada, mas a equipe poderá confirmar dados e documentos.</p>
        </section>
      </section>
    </main>
  )
}

function computeMissingFields(payload: any, link: any) {
  const missing: string[] = []
  if (!payload.patient_name?.trim()) missing.push('nome completo')
  if (link?.require_cpf && !onlyDigits(payload.patient_cpf)) missing.push('CPF')
  if (!payload.patient_phone?.trim() && !payload.patient_email?.trim()) missing.push('telefone ou e-mail')
  if (!payload.reason?.trim()) missing.push('motivo do atendimento')
  if (link?.require_health_plan) {
    if (!payload.health_plan_provider?.trim()) missing.push('operadora')
    if (!payload.health_plan_card_number?.trim()) missing.push('número da carteirinha')
  }
  if (!payload.consent_lgpd) missing.push('consentimento LGPD')
  return missing
}

function normalizePayload(payload: any) {
  return {
    ...payload,
    patient_cpf: onlyDigits(payload.patient_cpf) || null,
    patient_birth_date: payload.patient_birth_date || null,
    patient_phone: payload.patient_phone || null,
    patient_email: payload.patient_email || null,
    companion_name: payload.companion_name || null,
    companion_phone: payload.companion_phone || null,
    plan_valid_until: payload.plan_valid_until || null,
    health_plan_provider: payload.health_plan_provider || null,
    health_plan_card_number: payload.health_plan_card_number || null,
    health_plan_type: payload.health_plan_type || null,
    plan_holder_name: payload.plan_holder_name || null,
  }
}

function onlyDigits(value: string) {
  return String(value || '').replace(/\D/g, '')
}

function Info({ icon: Icon, label, value }: any) {
  return <div className="rounded-2xl bg-white/10 border border-white/10 p-3"><Icon className="w-5 h-5 text-emerald-200 mb-2" /><p className="text-xs text-white/55">{label}</p><p className="font-semibold">{value}</p></div>
}

function Field({ label, value, onChange, type = 'text', placeholder = '' }: any) {
  return <label className="block"><span className="text-sm font-semibold text-gray-700 mb-1 block">{label}</span><input type={type} value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20" /></label>
}

function Area({ label, value, onChange, placeholder = '' }: any) {
  return <label className="block"><span className="text-sm font-semibold text-gray-700 mb-1 block">{label}</span><textarea value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full min-h-[90px] rounded-xl border border-gray-200 px-3 py-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20" /></label>
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex items-start gap-2"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1" /><span>{label}</span></label>
}
