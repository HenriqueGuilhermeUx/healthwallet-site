'use client'

import { useState } from 'react'
import { AlertTriangle, BadgeCheck, Loader2, ShieldCheck, ShieldOff } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { api, type CrmValidationResult } from '@/lib/api'

type Feedback = {
  kind: 'error' | 'unavailable'
  message: string
} | null

function formatDateTime(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function sourceLabel(source?: string | null) {
  if (!source) return ''
  if (source === 'CFM_LISTAMEDICOS') return 'consulta automática ao CFM (Listamedicos)'
  if (source.startsWith('MANUAL_')) return 'consulta manual registrada pela equipe MyDataMed na fonte oficial'
  return source
}

/**
 * Validação de CRM do médico logado.
 *
 * Estados: não validado (assinatura bloqueada), validando, validado
 * (data + fonte), divergência/erro e indisponível (503 sem a chave do CFM).
 * Nenhum estado de falha libera assinatura — quem decide é o servidor,
 * que só grava `crm_verified_at` com CRM ativo e nome conferido.
 */
export default function CrmValidationCard() {
  const { professional, refreshProfessional } = useAuth()
  const [validating, setValidating] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [justValidated, setJustValidated] = useState<CrmValidationResult | null>(null)

  if (!professional || professional.professional_type !== 'medico') return null

  const verifiedAt = justValidated?.verifiedAt || professional.crm_verified_at || null
  const source = justValidated?.source || professional.crm_verification_source || null
  const nextCheckAt = justValidated?.nextCheckAt || professional.crm_check_due_at || null
  const registerLabel = professional.professional_register
    ? `CRM ${professional.professional_register}${professional.register_state ? `/${professional.register_state}` : ''}`
    : null

  async function handleValidate() {
    setValidating(true)
    setFeedback(null)
    try {
      const result = await api.validateCrm()
      if (result.ok && result.verifiedAt) {
        setJustValidated(result)
        toast.success('CRM validado no CFM. Assinatura liberada.')
        await refreshProfessional()
        return
      }
      if (result.code === 'CRM_UNAVAILABLE' || result.status === 503) {
        setFeedback({
          kind: 'unavailable',
          message:
            result.error ||
            'Validação automática indisponível no momento. Seu CRM ainda não foi validado.',
        })
        return
      }
      setFeedback({
        kind: 'error',
        message: result.error || 'Não foi possível validar seu CRM agora. Nada foi alterado.',
      })
    } catch {
      setFeedback({
        kind: 'error',
        message: 'Falha de conexão ao validar o CRM. Nada foi alterado; tente novamente.',
      })
    } finally {
      setValidating(false)
    }
  }

  return (
    <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ' +
              (verifiedAt ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700')
            }
          >
            {verifiedAt ? <BadgeCheck className="h-5 w-5" /> : <ShieldOff className="h-5 w-5" />}
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900">Validação do CRM</h2>
            {registerLabel && <p className="mt-0.5 text-sm text-gray-500">{registerLabel}</p>}
            {verifiedAt ? (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-600">
                <strong className="text-emerald-700">CRM validado</strong> em{' '}
                {formatDateTime(verifiedAt)}
                {source ? <> via {sourceLabel(source)}</> : null}. A assinatura de receitas e
                documentos está liberada.
                {nextCheckAt ? (
                  <> Próxima revalidação prevista: {formatDateTime(nextCheckAt)}.</>
                ) : null}
              </p>
            ) : (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-600">
                Seu CRM ainda <strong>não foi validado</strong>. A assinatura de receitas e
                documentos exige a validação do registro no CFM e fica bloqueada até ela ser
                concluída. A consulta usa o número, a UF e o nome cadastrados no seu perfil.
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleValidate}
          disabled={validating || !professional.professional_register}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white disabled:opacity-50"
        >
          {validating ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <ShieldCheck className="h-5 w-5" />
          )}
          {validating ? 'Validando...' : verifiedAt ? 'Revalidar meu CRM' : 'Validar meu CRM'}
        </button>
      </div>

      {!professional.professional_register && (
        <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Cadastre seu número de CRM e a UF no perfil para poder validar.
        </p>
      )}

      {feedback && (
        <div
          role="alert"
          className={
            'mt-4 flex items-start gap-3 rounded-2xl border p-4 text-sm leading-relaxed ' +
            (feedback.kind === 'unavailable'
              ? 'border-blue-200 bg-blue-50 text-blue-950'
              : 'border-red-200 bg-red-50 text-red-900')
          }
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{feedback.message}</p>
        </div>
      )}
    </section>
  )
}
