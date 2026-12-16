'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { toast } from 'sonner'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle,
  Download,
  FileSearch,
  Loader2,
  Printer,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import Link from 'next/link'
import {
  CATEGORIA_LABEL,
  analisarGlosa,
  fmt,
  parseDemonstrativoCsv,
  parseDemonstrativoTiss,
  parseGuiasTiss,
  parseTabelaCsv,
  relatorioParaCsv,
  type CategoriaAchado,
  type GuiaTiss,
  type ItemDemonstrativo,
  type ItemTabela,
  type RelatorioGlosa,
} from '@/lib/glosa'
import {
  EXEMPLO_DEMONSTRATIVO_XML,
  EXEMPLO_GUIAS_XML,
  EXEMPLO_TABELA_CSV,
} from '@/lib/glosa-exemplo'

// Recuperação de receita / glosa — porta de entrada para clínicas
// estabelecidas. Simples, útil e fácil: a clínica sobe os arquivos que já
// tem (XMLs TISS, demonstrativo, tabela) e vê quanto ficou pelo caminho,
// separado em recuperável provável, depende de documento, erro da clínica
// e glosa legítima.
//
// Privacidade: tudo é processado no navegador. Nenhum arquivo é enviado
// ao servidor, nada é salvo, e dados do paciente são ignorados pelo parser.

const CATEGORIA_COR: Record<CategoriaAchado, string> = {
  recuperavel_provavel: 'bg-emerald-100 text-emerald-800',
  depende_documento: 'bg-amber-100 text-amber-800',
  erro_clinica: 'bg-red-100 text-red-800',
  glosa_legitima: 'bg-slate-200 text-slate-700',
  inconclusivo: 'bg-violet-100 text-violet-800',
  pendente: 'bg-blue-100 text-blue-800',
}

async function lerArquivos(files: FileList | null): Promise<{ nome: string; texto: string }[]> {
  if (!files) return []
  const out: { nome: string; texto: string }[] = []
  for (const file of Array.from(files)) {
    out.push({ nome: file.name, texto: await file.text() })
  }
  return out
}

export default function GlosaPage() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [guias, setGuias] = useState<GuiaTiss[]>([])
  const [demonstrativos, setDemonstrativos] = useState<ItemDemonstrativo[]>([])
  const [tabela, setTabela] = useState<ItemTabela[]>([])
  const [relatorio, setRelatorio] = useState<RelatorioGlosa | null>(null)
  const [processando, setProcessando] = useState(false)
  const [filtro, setFiltro] = useState<CategoriaAchado | 'todas'>('todas')

  useEffect(() => {
    if (!authLoading && !user) router.push('/login')
  }, [authLoading, user, router])

  const podeAnalisar = guias.length + demonstrativos.length > 0

  async function onGuias(files: FileList | null) {
    const arquivos = await lerArquivos(files)
    const novas = arquivos.flatMap((a) => parseGuiasTiss(a.texto, a.nome))
    if (arquivos.length && novas.length === 0)
      toast.error('Nenhuma guia TISS reconhecida nesses arquivos. Confira se são os XMLs das guias enviadas.')
    else if (novas.length) toast.success(`${novas.length} guia(s) lida(s).`)
    setGuias((prev) => [...prev, ...novas])
    setRelatorio(null)
  }

  async function onDemonstrativos(files: FileList | null) {
    const arquivos = await lerArquivos(files)
    const novos = arquivos.flatMap((a) =>
      a.nome.toLowerCase().endsWith('.csv')
        ? parseDemonstrativoCsv(a.texto, a.nome)
        : parseDemonstrativoTiss(a.texto, a.nome)
    )
    if (arquivos.length && novos.length === 0)
      toast.error('Nenhum item de demonstrativo reconhecido. Aceita XML TISS de retorno ou CSV.')
    else if (novos.length) toast.success(`${novos.length} item(ns) de demonstrativo lido(s).`)
    setDemonstrativos((prev) => [...prev, ...novos])
    setRelatorio(null)
  }

  async function onTabela(files: FileList | null) {
    const arquivos = await lerArquivos(files)
    const novos = arquivos.flatMap((a) => parseTabelaCsv(a.texto))
    if (arquivos.length && novos.length === 0)
      toast.error('Tabela não reconhecida. CSV com colunas: codigo_tuss, descricao, valor_contratado, operadora.')
    else if (novos.length) toast.success(`${novos.length} preço(s) contratado(s) lido(s).`)
    setTabela((prev) => [...prev, ...novos])
    setRelatorio(null)
  }

  function analisar() {
    setProcessando(true)
    // Processamento local e síncrono; o timeout só deixa a tela respirar.
    setTimeout(() => {
      setRelatorio(analisarGlosa(guias, demonstrativos, tabela))
      setProcessando(false)
    }, 50)
  }

  function usarExemplo() {
    setGuias(parseGuiasTiss(EXEMPLO_GUIAS_XML, 'exemplo-guias.xml'))
    setDemonstrativos(parseDemonstrativoTiss(EXEMPLO_DEMONSTRATIVO_XML, 'exemplo-demonstrativo.xml'))
    setTabela(parseTabelaCsv(EXEMPLO_TABELA_CSV))
    setRelatorio(null)
    toast.success('Dados de exemplo carregados (fictícios). Clique em Analisar.')
  }

  function limpar() {
    setGuias([])
    setDemonstrativos([])
    setTabela([])
    setRelatorio(null)
  }

  function baixarCsv() {
    if (!relatorio) return
    const blob = new Blob([relatorioParaCsv(relatorio)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'diagnostico-glosa.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const achadosFiltrados = useMemo(() => {
    if (!relatorio) return []
    return filtro === 'todas'
      ? relatorio.achados
      : relatorio.achados.filter((a) => a.categoria === filtro)
  }, [relatorio, filtro])

  if (authLoading || !user) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
      </div>
    )
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Voltar
      </Link>
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <FileSearch className="h-7 w-7 text-emerald-600" />
        Recuperação de receita — diagnóstico de glosa
      </h1>
      <p className="mt-2 max-w-3xl text-slate-600">
        Suba os arquivos que sua clínica já tem e veja quanto ficou pelo caminho: cobrado abaixo da
        tabela, glosa contestável, guia sem pagamento. O relatório separa o que é{' '}
        <strong>recuperável provável</strong> do que é <strong>erro da clínica</strong> e{' '}
        <strong>glosa legítima</strong> — sem inflar número.
      </p>
      <p className="mt-2 flex max-w-3xl items-start gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Privacidade: tudo é processado no seu navegador. Nenhum arquivo é enviado ou salvo, e
          nome/CPF/carteirinha do paciente são ignorados — o cruzamento usa só número da guia,
          códigos TUSS e valores.
        </span>
      </p>

      <section className="mt-6 grid gap-4 md:grid-cols-3">
        <UploadCard
          titulo="1. Guias enviadas (XML TISS)"
          descricao="XMLs do lote enviado às operadoras: consulta, SP/SADT, internação. Pode selecionar vários."
          contagem={guias.length ? `${guias.length} guia(s) carregada(s)` : undefined}
          accept=".xml"
          onFiles={onGuias}
        />
        <UploadCard
          titulo="2. Demonstrativo da operadora"
          descricao="XML TISS de retorno (análise de conta/pagamento) ou CSV com guia, apresentado, liberado e motivo da glosa."
          contagem={demonstrativos.length ? `${demonstrativos.length} item(ns) carregado(s)` : undefined}
          accept=".xml,.csv"
          onFiles={onDemonstrativos}
        />
        <UploadCard
          titulo="3. Tabela contratada (CSV)"
          descricao="Colunas: codigo_tuss, descricao, valor_contratado, operadora. É o que permite achar cobrança abaixo do contrato."
          contagem={tabela.length ? `${tabela.length} preço(s) carregado(s)` : undefined}
          accept=".csv"
          onFiles={onTabela}
        />
      </section>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          onClick={analisar}
          disabled={!podeAnalisar || processando}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 font-semibold text-white disabled:opacity-40"
        >
          {processando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
          Analisar
        </button>
        <button onClick={usarExemplo} className="rounded-lg border border-slate-300 px-4 py-2.5 font-medium">
          Testar com dados de exemplo
        </button>
        {(guias.length || demonstrativos.length || tabela.length) > 0 && (
          <button onClick={limpar} className="rounded-lg px-3 py-2.5 text-slate-500 underline">
            Limpar tudo
          </button>
        )}
      </div>

      {relatorio && (
        <section className="mt-8">
          {relatorio.avisos.map((aviso) => (
            <p key={aviso} className="mb-2 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {aviso}
            </p>
          ))}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Resumo titulo="Faturado analisado" valor={fmt(relatorio.totais.faturado || relatorio.totais.apresentado)} detalhe={`${relatorio.totais.guiasAnalisadas} guias · ${relatorio.totais.itensDemonstrativo} itens de demonstrativo`} />
            <Resumo titulo="Liberado pela operadora" valor={fmt(relatorio.totais.liberado)} detalhe={`Glosado: ${fmt(relatorio.totais.glosado)}`} />
            <Resumo
              titulo="Recuperável provável (estimativa)"
              valor={fmt(relatorio.totais.recuperavelEstimado)}
              detalhe={`${relatorio.totais.percentualRecuperavel.toLocaleString('pt-BR')}% do faturado analisado`}
              destaque
            />
            <Resumo titulo="Pendente sem retorno" valor={fmt(relatorio.totais.pendenteSemDemonstrativo)} detalhe="Guias enviadas sem demonstrativo" />
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Resumo titulo="Depende de documento" valor={fmt(relatorio.totais.dependeDocumento)} detalhe="Autorização, laudo, assinatura…" />
            <Resumo titulo="Erro da clínica" valor={fmt(relatorio.totais.erroClinica)} detalhe="Prazo, codificação…" />
            <Resumo titulo="Glosa legítima" valor={fmt(relatorio.totais.glosaLegitima)} detalhe="Duplicidade, fora de contrato, acima da tabela" />
            <Resumo titulo="Inconclusivo" valor={fmt(relatorio.totais.inconclusivo)} detalhe="Precisa de revisão humana" />
          </div>

          <p className="mt-4 max-w-3xl text-sm text-slate-500">
            Ressalvas: &ldquo;recuperável provável&rdquo; é estimativa para priorização, não promessa.
            A recuperação depende do contrato, do prazo de recurso de cada operadora, da documentação
            e da aceitação da operadora. Confira os prazos antes de protocolar qualquer recurso.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3 print:hidden">
            <button onClick={baixarCsv} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 font-medium">
              <Download className="h-4 w-4" /> Baixar planilha (CSV)
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 font-medium">
              <Printer className="h-4 w-4" /> Imprimir / salvar PDF
            </button>
            <select
              value={filtro}
              onChange={(e) => setFiltro(e.target.value as CategoriaAchado | 'todas')}
              className="rounded-lg border border-slate-300 px-3 py-2"
              aria-label="Filtrar por categoria"
            >
              <option value="todas">Todas as categorias</option>
              {(Object.keys(CATEGORIA_LABEL) as CategoriaAchado[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORIA_LABEL[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2">Categoria</th>
                  <th className="px-3 py-2">Guia</th>
                  <th className="px-3 py-2">Achado</th>
                  <th className="px-3 py-2 text-right">Valor</th>
                  <th className="px-3 py-2">Próximo passo</th>
                </tr>
              </thead>
              <tbody>
                {achadosFiltrados.map((a, i) => (
                  <tr key={i} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${CATEGORIA_COR[a.categoria]}`}>
                        {CATEGORIA_LABEL[a.categoria]}
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{a.guia || '—'}</td>
                    <td className="px-3 py-2">
                      {a.descricao}
                      <span className="block text-xs text-slate-400">Regra: {a.regra}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">{fmt(a.valor)}</td>
                    <td className="px-3 py-2 text-slate-600">{a.proximoPasso}</td>
                  </tr>
                ))}
                {achadosFiltrados.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                      <CheckCircle className="mx-auto mb-1 h-5 w-5 text-emerald-600" />
                      Nenhum achado nesta categoria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <Ranking titulo="Por operadora" linhas={relatorio.porOperadora.map((o) => [o.operadora, `recuperável ${fmt(o.recuperavel)} · glosado ${fmt(o.glosado)}`])} />
            <Ranking titulo="Procedimentos com achados" linhas={relatorio.porProcedimento.map((p) => [p.codigoTuss, `${p.ocorrencias}x · ${fmt(p.valor)}`])} />
            <Ranking titulo="Motivos de glosa" linhas={relatorio.porMotivoGlosa.map((m) => [m.motivo, `${m.ocorrencias}x · ${fmt(m.valor)}`])} />
          </div>
        </section>
      )}
    </main>
  )
}

function UploadCard({
  titulo,
  descricao,
  contagem,
  accept,
  onFiles,
}: {
  titulo: string
  descricao: string
  contagem?: string
  accept: string
  onFiles: (files: FileList | null) => void
}) {
  return (
    <label className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-300 p-4 hover:border-emerald-500">
      <span className="flex items-center gap-2 font-semibold">
        <Upload className="h-4 w-4 text-emerald-600" /> {titulo}
      </span>
      <span className="mt-1 block text-sm text-slate-500">{descricao}</span>
      {contagem && <span className="mt-2 block text-sm font-medium text-emerald-700">{contagem}</span>}
      <input type="file" multiple accept={accept} className="hidden" onChange={(e) => onFiles(e.target.files)} />
    </label>
  )
}

function Resumo({ titulo, valor, detalhe, destaque }: { titulo: string; valor: string; detalhe: string; destaque?: boolean }) {
  return (
    <div className={`rounded-xl border p-4 ${destaque ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200'}`}>
      <p className="text-sm text-slate-500">{titulo}</p>
      <p className={`text-2xl font-bold ${destaque ? 'text-emerald-800' : ''}`}>{valor}</p>
      <p className="text-xs text-slate-500">{detalhe}</p>
    </div>
  )
}

function Ranking({ titulo, linhas }: { titulo: string; linhas: [string, string][] }) {
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">{titulo}</h3>
      {linhas.length === 0 ? (
        <p className="mt-2 text-sm text-slate-400">Sem dados.</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {linhas.slice(0, 8).map(([nome, valor]) => (
            <li key={nome} className="flex justify-between gap-2">
              <span className="truncate">{nome}</span>
              <span className="shrink-0 text-slate-500">{valor}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
