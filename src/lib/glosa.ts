// Motor de recuperação de receita / glosa — MyDataMed
// ---------------------------------------------------------------------------
// Diagnóstico determinístico a partir dos arquivos que a clínica já tem:
//   (a) XMLs TISS das guias enviadas (consulta, SP/SADT, internação)
//   (b) demonstrativo de pagamento/glosa da operadora (XML TISS ou CSV)
//   (c) tabela contratada por operadora (CSV)
//
// Decisões de privacidade (LGPD):
//   - Todo o processamento acontece NO NAVEGADOR do profissional. Nenhum
//     arquivo é enviado ao servidor, nada é persistido.
//   - Nome, CPF, carteirinha e qualquer identificador do beneficiário são
//     ignorados pelo parser: não entram nas estruturas nem no relatório.
//     O cruzamento usa apenas número da guia + valores + códigos TUSS.
//
// Honestidade do diagnóstico:
//   - "Recuperável" é ESTIMATIVA para priorização, nunca promessa. A
//     recuperação depende de contrato, prazo de recurso, documentação e
//     aceitação da operadora.
//   - Cada achado carrega a regra que o gerou e o nível de incerteza.
//   - Glosa legítima e erro da clínica são separados explicitamente:
//     inflar o potencial destruiria a credibilidade do diagnóstico.

export type CategoriaAchado =
  | 'recuperavel_provavel'
  | 'depende_documento'
  | 'erro_clinica'
  | 'glosa_legitima'
  | 'inconclusivo'
  | 'pendente'

export const CATEGORIA_LABEL: Record<CategoriaAchado, string> = {
  recuperavel_provavel: 'Recuperável provável',
  depende_documento: 'Depende de documento',
  erro_clinica: 'Erro da clínica',
  glosa_legitima: 'Glosa legítima',
  inconclusivo: 'Inconclusivo — revisar',
  pendente: 'Pendente / sem retorno',
}

export interface ProcedimentoGuia {
  codigoTuss: string
  descricao?: string
  quantidade: number
  valorUnitario: number
  valorTotal: number
}

export interface GuiaTiss {
  numeroGuiaPrestador: string
  numeroGuiaOperadora?: string
  tipoGuia: string // consulta | sp-sadt | internacao | outra
  registroAns?: string
  operadora?: string
  dataAtendimento?: string
  procedimentos: ProcedimentoGuia[]
  valorTotal: number
  arquivo: string
}

export interface ItemDemonstrativo {
  numeroGuiaPrestador?: string
  numeroGuiaOperadora?: string
  operadora?: string
  registroAns?: string
  data?: string
  valorApresentado: number
  valorLiberado: number
  valorGlosado: number
  glosas: { codigo?: string; descricao?: string; valor: number }[]
  arquivo: string
}

export interface ItemTabela {
  codigoTuss: string
  descricao?: string
  valorContratado: number
  operadora?: string
}

export interface Achado {
  categoria: CategoriaAchado
  tipo: string
  guia?: string
  operadora?: string
  codigoTuss?: string
  descricao: string
  valor: number
  regra: string
  proximoPasso: string
  arquivo?: string
}

export interface RelatorioGlosa {
  totais: {
    guiasAnalisadas: number
    itensDemonstrativo: number
    faturado: number
    apresentado: number
    liberado: number
    glosado: number
    recuperavelEstimado: number
    dependeDocumento: number
    erroClinica: number
    glosaLegitima: number
    inconclusivo: number
    pendenteSemDemonstrativo: number
    percentualRecuperavel: number // sobre o faturado analisado
  }
  achados: Achado[]
  porOperadora: { operadora: string; faturado: number; glosado: number; recuperavel: number }[]
  porProcedimento: { codigoTuss: string; ocorrencias: number; valor: number }[]
  porMotivoGlosa: { motivo: string; ocorrencias: number; valor: number }[]
  avisos: string[]
}

// ---------------------------------------------------------------------------
// Utilidades de parsing (tolerantes a namespace ans: e a variações de versão)
// ---------------------------------------------------------------------------

function stripNs(xml: string): string {
  return xml
    .replace(/<\/?[a-zA-Z0-9_]+:/g, (m) => (m.startsWith('</') ? '</' : '<'))
    .replace(/\sxmlns(:[a-zA-Z0-9_]+)?="[^"]*"/g, '')
}

function tagText(block: string, tag: string): string | undefined {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'))
  return m ? decodeXml(m[1].trim()) : undefined
}

function blocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'gi')
  const out: string[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) !== null) out.push(m[1])
  return out
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

export function parseValor(raw: string | undefined): number {
  if (!raw) return 0
  let s = String(raw).trim().replace(/[R$\s]/g, '')
  if (!s) return 0
  // 1.234,56 -> 1234.56 ; 1234.56 -> 1234.56 ; 1234,56 -> 1234.56
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.')
  else if (s.includes(',')) s = s.replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

const round2 = (n: number) => Math.round(n * 100) / 100

// ---------------------------------------------------------------------------
// Parser de guias TISS
// ---------------------------------------------------------------------------

const GUIA_TAGS: Record<string, string> = {
  guiaConsulta: 'consulta',
  'guiaSP-SADT': 'sp-sadt',
  guiaSPSADT: 'sp-sadt',
  guiaSolicitacaoInternacao: 'internacao',
  guiaResumoInternacao: 'internacao',
  guiaHonorarioIndividual: 'honorario',
  guiaOdonto: 'odonto',
}

export function parseGuiasTiss(xmlBruto: string, arquivo = ''): GuiaTiss[] {
  const xml = stripNs(xmlBruto)
  const registroAns =
    tagText(xml, 'registroANS') || tagText(xml, 'registroAnsOperadora') || undefined
  const guias: GuiaTiss[] = []

  for (const [tag, tipo] of Object.entries(GUIA_TAGS)) {
    for (const bloco of blocks(xml, tag)) {
      const numeroGuiaPrestador =
        tagText(bloco, 'numeroGuiaPrestador') || tagText(bloco, 'numeroGuia') || ''
      if (!numeroGuiaPrestador) continue

      const procedimentos: ProcedimentoGuia[] = []
      const procBlocks = [
        ...blocks(bloco, 'procedimentoExecutado'),
        ...blocks(bloco, 'procedimentoRealizado'),
        ...blocks(bloco, 'outrasDespesas'), // despesas: mesma estrutura de valor
      ]
      for (const p of procBlocks) {
        const codigo =
          tagText(p, 'codigoProcedimento') ||
          tagText(p, 'codigoDespesa') ||
          tagText(p, 'codigoTabela') ||
          ''
        const qtd = parseValor(tagText(p, 'quantidadeExecutada') || tagText(p, 'quantidade')) || 1
        const unit = parseValor(tagText(p, 'valorUnitario'))
        const total =
          parseValor(tagText(p, 'valorTotal')) || round2(unit * qtd)
        if (!codigo && !total) continue
        procedimentos.push({
          codigoTuss: codigo.replace(/\D/g, ''),
          descricao: tagText(p, 'descricaoProcedimento'),
          quantidade: qtd,
          valorUnitario: unit || (qtd ? round2(total / qtd) : total),
          valorTotal: total,
        })
      }
      // Guia de consulta: procedimento fica em dadosAtendimento
      if (procedimentos.length === 0) {
        const codigo = tagText(bloco, 'codigoProcedimento')
        const valor = parseValor(
          tagText(bloco, 'valorProcedimento') || tagText(bloco, 'valorTotalGeral')
        )
        if (codigo) {
          procedimentos.push({
            codigoTuss: codigo.replace(/\D/g, ''),
            quantidade: 1,
            valorUnitario: valor,
            valorTotal: valor,
          })
        }
      }

      const valorTotal =
        parseValor(tagText(bloco, 'valorTotalGeral')) ||
        round2(procedimentos.reduce((s, p) => s + p.valorTotal, 0))

      guias.push({
        numeroGuiaPrestador: numeroGuiaPrestador.trim(),
        numeroGuiaOperadora: tagText(bloco, 'numeroGuiaOperadora')?.trim(),
        tipoGuia: tipo,
        registroAns,
        dataAtendimento:
          tagText(bloco, 'dataAtendimento') ||
          tagText(bloco, 'dataExecucao') ||
          tagText(bloco, 'dataInicioFaturamento'),
        procedimentos,
        valorTotal,
        arquivo,
      })
    }
  }
  return guias
}

// ---------------------------------------------------------------------------
// Parser de demonstrativo (XML TISS de retorno da operadora)
// ---------------------------------------------------------------------------

export function parseDemonstrativoTiss(xmlBruto: string, arquivo = ''): ItemDemonstrativo[] {
  const xml = stripNs(xmlBruto)
  const registroAns = tagText(xml, 'registroANS') || undefined
  const itens: ItemDemonstrativo[] = []

  const guiaBlocks = [
    ...blocks(xml, 'guiaAnalise'),
    ...blocks(xml, 'dadosGuia'),
    ...blocks(xml, 'guiaDemonstrativo'),
  ]
  for (const bloco of guiaBlocks) {
    const numeroGuiaPrestador = tagText(bloco, 'numeroGuiaPrestador')?.trim()
    const numeroGuiaOperadora = tagText(bloco, 'numeroGuiaOperadora')?.trim()
    if (!numeroGuiaPrestador && !numeroGuiaOperadora) continue

    const glosas: ItemDemonstrativo['glosas'] = []
    for (const g of [...blocks(bloco, 'glosaGuia'), ...blocks(bloco, 'glosaProcedimento'), ...blocks(bloco, 'glosa')]) {
      glosas.push({
        codigo: tagText(g, 'codigoGlosa') || tagText(g, 'tipoGlosa'),
        descricao: tagText(g, 'descricaoGlosa'),
        valor: parseValor(tagText(g, 'valorGlosa')),
      })
    }

    const apresentado = parseValor(
      tagText(bloco, 'valorApresentado') || tagText(bloco, 'valorInformado')
    )
    const liberado = parseValor(
      tagText(bloco, 'valorLiberado') ||
        tagText(bloco, 'valorPago') ||
        tagText(bloco, 'valorProcessado')
    )
    let glosado = parseValor(tagText(bloco, 'valorGlosa'))
    if (!glosado && glosas.length) glosado = round2(glosas.reduce((s, g) => s + g.valor, 0))
    if (!glosado && apresentado > liberado) glosado = round2(apresentado - liberado)

    itens.push({
      numeroGuiaPrestador,
      numeroGuiaOperadora,
      registroAns,
      data: tagText(bloco, 'dataRealizacao') || tagText(bloco, 'dataPagamento'),
      valorApresentado: apresentado,
      valorLiberado: liberado,
      valorGlosado: glosado,
      glosas,
      arquivo,
    })
  }
  return itens
}

// ---------------------------------------------------------------------------
// CSV (tabela contratada e demonstrativo) — aceita ; ou , e decimal com vírgula
// ---------------------------------------------------------------------------

export function parseCsv(texto: string): Record<string, string>[] {
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim())
  if (linhas.length < 2) return []
  const delim = (linhas[0].match(/;/g)?.length || 0) >= (linhas[0].match(/,/g)?.length || 0) ? ';' : ','
  const split = (linha: string) => {
    const out: string[] = []
    let atual = ''
    let aspas = false
    for (const ch of linha) {
      if (ch === '"') aspas = !aspas
      else if (ch === delim && !aspas) {
        out.push(atual.trim())
        atual = ''
      } else atual += ch
    }
    out.push(atual.trim())
    return out
  }
  const norm = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')
  const headers = split(linhas[0]).map(norm)
  return linhas.slice(1).map((linha) => {
    const cols = split(linha)
    const row: Record<string, string> = {}
    headers.forEach((h, i) => (row[h] = cols[i] ?? ''))
    return row
  })
}

function pick(row: Record<string, string>, ...keys: string[]): string | undefined {
  for (const k of keys) if (row[k]) return row[k]
  return undefined
}

export function parseTabelaCsv(texto: string): ItemTabela[] {
  return parseCsv(texto)
    .map((row) => ({
      codigoTuss: (pick(row, 'codigotuss', 'codigo', 'tuss', 'codigoprocedimento') || '').replace(/\D/g, ''),
      descricao: pick(row, 'descricao', 'procedimento', 'nome'),
      valorContratado: parseValor(
        pick(row, 'valorcontratado', 'valor', 'preco', 'valorunitario', 'tabela')
      ),
      operadora: pick(row, 'operadora', 'convenio', 'plano'),
    }))
    .filter((i) => i.codigoTuss && i.valorContratado > 0)
}

export function parseDemonstrativoCsv(texto: string, arquivo = ''): ItemDemonstrativo[] {
  return parseCsv(texto)
    .map((row) => {
      const apresentado = parseValor(pick(row, 'valorapresentado', 'apresentado', 'valorfaturado', 'faturado'))
      const liberado = parseValor(pick(row, 'valorliberado', 'liberado', 'valorpago', 'pago', 'valorprocessado'))
      let glosado = parseValor(pick(row, 'valorglosado', 'glosado', 'valorglosa', 'glosa'))
      if (!glosado && apresentado > liberado) glosado = round2(apresentado - liberado)
      const codigo = pick(row, 'codigoglosa', 'motivoglosa', 'codigo')
      const descricao = pick(row, 'descricaoglosa', 'motivo', 'descricao')
      return {
        numeroGuiaPrestador: pick(row, 'numeroguiaprestador', 'guia', 'numeroguia', 'guiaprestador'),
        numeroGuiaOperadora: pick(row, 'numeroguiaoperadora', 'guiaoperadora'),
        operadora: pick(row, 'operadora', 'convenio', 'plano'),
        data: pick(row, 'data', 'datapagamento', 'competencia'),
        valorApresentado: apresentado,
        valorLiberado: liberado,
        valorGlosado: glosado,
        glosas: glosado > 0 ? [{ codigo, descricao, valor: glosado }] : [],
        arquivo,
      }
    })
    .filter((i) => i.numeroGuiaPrestador || i.numeroGuiaOperadora)
}

// ---------------------------------------------------------------------------
// Classificação de glosa por motivo (regras explícitas e auditáveis)
// ---------------------------------------------------------------------------

interface RegraGlosa {
  categoria: CategoriaAchado
  padroes: RegExp
  explicacao: string
  proximoPasso: string
}

// Ordem importa: a primeira regra que casar decide. Motivo desconhecido cai
// em "inconclusivo" — nunca inflamos o recuperável com chute.
const REGRAS_GLOSA: RegraGlosa[] = [
  {
    categoria: 'glosa_legitima',
    padroes: /duplic|j[aá] (foi )?pago|cobran[çc]a em duplicidade/i,
    explicacao: 'Cobrança duplicada ou já paga: a operadora tende a estar certa.',
    proximoPasso: 'Conferir se houve reapresentação; corrigir o processo para não duplicar.',
  },
  {
    categoria: 'erro_clinica',
    padroes: /fora do prazo|prazo (de apresenta|vencid)|apresenta[çc][aã]o tardia/i,
    explicacao: 'Apresentação fora do prazo contratual: recuperação improvável.',
    proximoPasso: 'Verificar prazo no contrato; ajustar rotina de faturamento mensal.',
  },
  {
    categoria: 'glosa_legitima',
    padroes: /n[aã]o contratado|fora da cobertura|sem cobertura|n[aã]o credenciado|procedimento n[aã]o coberto/i,
    explicacao: 'Procedimento fora do contrato/cobertura: glosa provavelmente legítima.',
    proximoPasso: 'Conferir contrato; se o procedimento é recorrente, negociar inclusão na tabela.',
  },
  {
    categoria: 'erro_clinica',
    padroes: /c[oó]digo (inv[aá]lido|inexistente|incorreto)|tuss inv[aá]lido|erro de codifica/i,
    explicacao: 'Erro de codificação TUSS na guia enviada pela clínica.',
    proximoPasso: 'Corrigir o código e reapresentar se o prazo contratual permitir.',
  },
  {
    categoria: 'depende_documento',
    padroes: /autoriza[çc][aã]o|senha|guia de autoriza/i,
    explicacao: 'Falta/divergência de autorização: recuperável se a autorização existia.',
    proximoPasso: 'Localizar a autorização/senha e anexar ao recurso; sem ela, a glosa se mantém.',
  },
  {
    categoria: 'depende_documento',
    padroes: /laudo|documenta[çc][aã]o|assinatura|relat[oó]rio|comprova|anexo|prontu[aá]rio/i,
    explicacao: 'Falta de documento comprobatório: recuperável com o documento certo.',
    proximoPasso: 'Reunir laudo/relatório/assinatura e protocolar recurso dentro do prazo.',
  },
  {
    categoria: 'recuperavel_provavel',
    padroes: /valor (divergente|incorreto|acima)|diverg[êe]ncia de valor|tabela|pre[çc]o/i,
    explicacao: 'Divergência de valor: contestável quando o cobrado está dentro da tabela contratada.',
    proximoPasso: 'Comparar com a tabela vigente na data e recorrer citando a cláusula/tabela.',
  },
  {
    categoria: 'depende_documento',
    padroes: /quantidade|excede|acima do (limite|autorizado)/i,
    explicacao: 'Quantidade glosada: depende de justificativa/autorização da quantidade realizada.',
    proximoPasso: 'Conferir quantidade autorizada x realizada e justificar clinicamente se for o caso.',
  },
  {
    categoria: 'inconclusivo',
    padroes: /./,
    explicacao: 'Motivo não reconhecido pelas regras: precisa de leitura humana do demonstrativo/contrato.',
    proximoPasso: 'Revisar manualmente com o contrato e o prazo de recurso antes de classificar.',
  },
]

export function classificarGlosa(codigo?: string, descricao?: string): RegraGlosa {
  const texto = `${codigo || ''} ${descricao || ''}`.trim()
  if (!texto) return REGRAS_GLOSA[REGRAS_GLOSA.length - 1]
  return REGRAS_GLOSA.find((r) => r.padroes.test(texto)) || REGRAS_GLOSA[REGRAS_GLOSA.length - 1]
}

// ---------------------------------------------------------------------------
// Motor de cruzamento
// ---------------------------------------------------------------------------

const EPS = 0.01

export function analisarGlosa(
  guias: GuiaTiss[],
  demonstrativos: ItemDemonstrativo[],
  tabela: ItemTabela[]
): RelatorioGlosa {
  const achados: Achado[] = []
  const avisos: string[] = []

  const tabelaPorCodigo = new Map<string, ItemTabela>()
  for (const item of tabela) {
    // Se houver várias operadoras, mantém o menor valor como referência
    // conservadora quando a guia não identifica a operadora.
    const atual = tabelaPorCodigo.get(item.codigoTuss)
    if (!atual || item.valorContratado < atual.valorContratado) tabelaPorCodigo.set(item.codigoTuss, item)
  }
  if (tabela.length === 0)
    avisos.push('Sem tabela contratada: divergências de valor contra o contrato não foram avaliadas.')
  if (demonstrativos.length === 0)
    avisos.push('Sem demonstrativo: glosas e pagamentos não foram avaliados, só as guias enviadas.')
  if (guias.length === 0)
    avisos.push('Sem guias TISS: só o demonstrativo foi analisado, sem conferir o que foi cobrado.')

  // 1) Cobrado x contratado, item a item
  for (const guia of guias) {
    for (const proc of guia.procedimentos) {
      const contratado = tabelaPorCodigo.get(proc.codigoTuss)
      if (!contratado) continue
      const esperado = round2(contratado.valorContratado * proc.quantidade)
      const diferenca = round2(esperado - proc.valorTotal)
      if (diferenca > EPS) {
        achados.push({
          categoria: 'recuperavel_provavel',
          tipo: 'cobrado_abaixo_tabela',
          guia: guia.numeroGuiaPrestador,
          operadora: guia.operadora || contratado.operadora,
          codigoTuss: proc.codigoTuss,
          descricao: `Cobrado ${fmt(proc.valorTotal)} por ${proc.quantidade}x ${proc.codigoTuss}; tabela contratada indica ${fmt(esperado)}.`,
          valor: diferenca,
          regra: 'valor cobrado < valor contratado x quantidade',
          proximoPasso: 'Conferir vigência da tabela na data do atendimento e corrigir o cadastro de preços; avaliar reapresentação/complemento se o contrato permitir.',
          arquivo: guia.arquivo,
        })
      } else if (diferenca < -EPS) {
        achados.push({
          categoria: 'glosa_legitima',
          tipo: 'cobrado_acima_tabela',
          guia: guia.numeroGuiaPrestador,
          operadora: guia.operadora || contratado.operadora,
          codigoTuss: proc.codigoTuss,
          descricao: `Cobrado ${fmt(proc.valorTotal)} por ${proc.quantidade}x ${proc.codigoTuss}, acima dos ${fmt(esperado)} da tabela: a diferença tende a ser glosada legitimamente.`,
          valor: round2(-diferenca),
          regra: 'valor cobrado > valor contratado x quantidade',
          proximoPasso: 'Corrigir o preço cadastrado para parar de gerar glosa recorrente.',
          arquivo: guia.arquivo,
        })
      }
    }
  }

  // 2) Demonstrativo: glosas classificadas + conciliação com a guia
  const guiaPorNumero = new Map<string, GuiaTiss>()
  for (const g of guias) {
    guiaPorNumero.set(g.numeroGuiaPrestador, g)
    if (g.numeroGuiaOperadora) guiaPorNumero.set(g.numeroGuiaOperadora, g)
  }
  const guiasComDemonstrativo = new Set<string>()

  for (const item of demonstrativos) {
    const guia =
      (item.numeroGuiaPrestador && guiaPorNumero.get(item.numeroGuiaPrestador)) ||
      (item.numeroGuiaOperadora && guiaPorNumero.get(item.numeroGuiaOperadora)) ||
      undefined
    if (guia) guiasComDemonstrativo.add(guia.numeroGuiaPrestador)
    const numeroGuia = item.numeroGuiaPrestador || item.numeroGuiaOperadora || '(sem número)'
    const operadora = item.operadora || guia?.operadora

    if (!guia && guias.length > 0) {
      achados.push({
        categoria: 'inconclusivo',
        tipo: 'demonstrativo_sem_guia',
        guia: numeroGuia,
        operadora,
        descricao: `Demonstrativo da guia ${numeroGuia} sem guia correspondente nos XMLs enviados (apresentado ${fmt(item.valorApresentado)}, liberado ${fmt(item.valorLiberado)}).`,
        valor: item.valorGlosado,
        regra: 'guia do demonstrativo não encontrada nas guias enviadas',
        proximoPasso: 'Incluir o XML dessa guia no próximo lote para fechar a conciliação.',
        arquivo: item.arquivo,
      })
    }

    if (item.valorGlosado > EPS) {
      const glosas = item.glosas.length
        ? item.glosas
        : [{ codigo: undefined, descricao: undefined, valor: item.valorGlosado }]
      for (const glosa of glosas) {
        const regra = classificarGlosa(glosa.codigo, glosa.descricao)
        achados.push({
          categoria: regra.categoria,
          tipo: 'glosa',
          guia: numeroGuia,
          operadora,
          descricao: `Glosa de ${fmt(glosa.valor)} na guia ${numeroGuia}${glosa.codigo ? ` (código ${glosa.codigo})` : ''}${glosa.descricao ? `: ${glosa.descricao}` : ''}. ${regra.explicacao}`,
          valor: glosa.valor,
          regra: `motivo da glosa -> ${CATEGORIA_LABEL[regra.categoria]}`,
          proximoPasso: regra.proximoPasso,
          arquivo: item.arquivo,
        })
      }
    } else if (
      guia &&
      item.valorLiberado + EPS < Math.min(guia.valorTotal, item.valorApresentado || guia.valorTotal)
    ) {
      // Pagamento menor sem glosa explicada no demonstrativo
      const devido = Math.min(guia.valorTotal, item.valorApresentado || guia.valorTotal)
      achados.push({
        categoria: 'inconclusivo',
        tipo: 'pagamento_menor_sem_glosa',
        guia: numeroGuia,
        operadora,
        descricao: `Guia ${numeroGuia}: liberado ${fmt(item.valorLiberado)} contra ${fmt(devido)} apresentado, sem glosa detalhada no demonstrativo.`,
        valor: round2(devido - item.valorLiberado),
        regra: 'valor liberado < valor apresentado, sem motivo de glosa informado',
        proximoPasso: 'Pedir o demonstrativo analítico à operadora e conferir desconto contratual/impostos.',
        arquivo: item.arquivo,
      })
    }
  }

  // 3) Guias enviadas sem retorno no demonstrativo
  if (demonstrativos.length > 0) {
    for (const guia of guias) {
      if (!guiasComDemonstrativo.has(guia.numeroGuiaPrestador)) {
        achados.push({
          categoria: 'pendente',
          tipo: 'guia_sem_demonstrativo',
          guia: guia.numeroGuiaPrestador,
          operadora: guia.operadora,
          descricao: `Guia ${guia.numeroGuiaPrestador} (${fmt(guia.valorTotal)}) enviada e sem retorno no demonstrativo analisado: não paga ou ainda em processamento.`,
          valor: guia.valorTotal,
          regra: 'guia enviada sem item correspondente no demonstrativo',
          proximoPasso: 'Conferir competência/prazo de pagamento da operadora; se vencido, cobrar formalmente.',
          arquivo: guia.arquivo,
        })
      }
    }
  }

  // Totais e rankings
  const faturado = round2(guias.reduce((s, g) => s + g.valorTotal, 0))
  const apresentado = round2(demonstrativos.reduce((s, d) => s + d.valorApresentado, 0))
  const liberado = round2(demonstrativos.reduce((s, d) => s + d.valorLiberado, 0))
  const glosado = round2(demonstrativos.reduce((s, d) => s + d.valorGlosado, 0))
  const somaCat = (cat: CategoriaAchado, tipos?: string[]) =>
    round2(
      achados
        .filter((a) => a.categoria === cat && (!tipos || tipos.includes(a.tipo)))
        .reduce((s, a) => s + a.valor, 0)
    )
  const recuperavel = somaCat('recuperavel_provavel')
  const basePercentual = faturado || apresentado

  const rank = <T,>(map: Map<string, T & { valor: number }>) =>
    [...map.entries()].sort((a, b) => b[1].valor - a[1].valor)

  const opMap = new Map<string, { operadora: string; faturado: number; glosado: number; recuperavel: number; valor: number }>()
  for (const g of guias) {
    const op = g.operadora || (g.registroAns ? `ANS ${g.registroAns}` : 'Operadora não identificada')
    const e = opMap.get(op) || { operadora: op, faturado: 0, glosado: 0, recuperavel: 0, valor: 0 }
    e.faturado = round2(e.faturado + g.valorTotal)
    opMap.set(op, e)
  }
  for (const a of achados) {
    const op = a.operadora || 'Operadora não identificada'
    const e = opMap.get(op) || { operadora: op, faturado: 0, glosado: 0, recuperavel: 0, valor: 0 }
    if (a.tipo === 'glosa') e.glosado = round2(e.glosado + a.valor)
    if (a.categoria === 'recuperavel_provavel') e.recuperavel = round2(e.recuperavel + a.valor)
    e.valor = e.recuperavel
    opMap.set(op, e)
  }

  const procMap = new Map<string, { codigoTuss: string; ocorrencias: number; valor: number }>()
  for (const a of achados) {
    if (!a.codigoTuss) continue
    const e = procMap.get(a.codigoTuss) || { codigoTuss: a.codigoTuss, ocorrencias: 0, valor: 0 }
    e.ocorrencias += 1
    e.valor = round2(e.valor + a.valor)
    procMap.set(a.codigoTuss, e)
  }

  const motivoMap = new Map<string, { motivo: string; ocorrencias: number; valor: number }>()
  for (const item of demonstrativos) {
    for (const g of item.glosas) {
      const motivo = g.descricao || (g.codigo ? `Código ${g.codigo}` : 'Sem motivo informado')
      const e = motivoMap.get(motivo) || { motivo, ocorrencias: 0, valor: 0 }
      e.ocorrencias += 1
      e.valor = round2(e.valor + g.valor)
      motivoMap.set(motivo, e)
    }
  }

  achados.sort((a, b) => b.valor - a.valor)

  return {
    totais: {
      guiasAnalisadas: guias.length,
      itensDemonstrativo: demonstrativos.length,
      faturado,
      apresentado,
      liberado,
      glosado,
      recuperavelEstimado: recuperavel,
      dependeDocumento: somaCat('depende_documento'),
      erroClinica: somaCat('erro_clinica'),
      glosaLegitima: somaCat('glosa_legitima'),
      inconclusivo: somaCat('inconclusivo'),
      pendenteSemDemonstrativo: somaCat('pendente'),
      percentualRecuperavel: basePercentual ? round2((recuperavel / basePercentual) * 100) : 0,
    },
    achados,
    porOperadora: rank(opMap).map(([, v]) => ({
      operadora: v.operadora,
      faturado: v.faturado,
      glosado: v.glosado,
      recuperavel: v.recuperavel,
    })),
    porProcedimento: rank(procMap).map(([, v]) => v),
    porMotivoGlosa: rank(motivoMap).map(([, v]) => v),
    avisos,
  }
}

export function fmt(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

// CSV auditável linha a linha (sem nenhum dado de paciente)
export function relatorioParaCsv(relatorio: RelatorioGlosa): string {
  const esc = (s: string | number | undefined) => `"${String(s ?? '').replace(/"/g, '""')}"`
  const linhas = [
    ['categoria', 'tipo', 'guia', 'operadora', 'codigo_tuss', 'valor', 'descricao', 'regra', 'proximo_passo', 'arquivo'].join(';'),
    ...relatorio.achados.map((a) =>
      [
        esc(CATEGORIA_LABEL[a.categoria]),
        esc(a.tipo),
        esc(a.guia),
        esc(a.operadora),
        esc(a.codigoTuss),
        a.valor.toFixed(2).replace('.', ','),
        esc(a.descricao),
        esc(a.regra),
        esc(a.proximoPasso),
        esc(a.arquivo),
      ].join(';')
    ),
  ]
  return '﻿' + linhas.join('\n')
}
