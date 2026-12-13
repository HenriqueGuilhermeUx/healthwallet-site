/**
 * Comparação de identidade para a validação de CRM.
 *
 * A consulta ao CFM só pode marcar `crm_verified_at` se o registro retornado
 * for do próprio profissional logado: mesmo número/UF cadastrados no perfil
 * e nome compatível com o nome cadastrado. Sem isso, qualquer pessoa poderia
 * cadastrar o CRM ativo de outro médico e liberar a assinatura em nome dele.
 */

const NAME_PARTICLES = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E'])

export function normalizeNameTokens(name: string | null | undefined): string[] {
  if (!name) return []
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !NAME_PARTICLES.has(token))
}

/**
 * Nomes compatíveis quando o primeiro e o último sobrenome batem, ou quando
 * um nome está contido no outro (ex.: nome do meio omitido no cadastro).
 * "João Silva" x "João Santos" NÃO é compatível.
 */
export function namesMatch(
  registeredName: string | null | undefined,
  officialName: string | null | undefined,
): boolean {
  const a = normalizeNameTokens(registeredName)
  const b = normalizeNameTokens(officialName)
  if (a.length < 2 || b.length < 2) return false

  if (a[0] === b[0] && a[a.length - 1] === b[b.length - 1]) return true

  const setA = new Set(a)
  const setB = new Set(b)
  const aInsideB = a.every((token) => setB.has(token))
  const bInsideA = b.every((token) => setA.has(token))
  return aInsideB || bInsideA
}

export function normalizeRegister(value: string | null | undefined): string {
  return String(value || '').replace(/\D/g, '').replace(/^0+/, '')
}

export function normalizeUf(value: string | null | undefined): string {
  return String(value || '').trim().toUpperCase()
}
