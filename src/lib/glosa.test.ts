import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  analisarGlosa,
  classificarGlosa,
  parseDemonstrativoCsv,
  parseDemonstrativoTiss,
  parseGuiasTiss,
  parseTabelaCsv,
  parseValor,
  relatorioParaCsv,
} from './glosa.js'
import {
  EXEMPLO_DEMONSTRATIVO_XML,
  EXEMPLO_GUIAS_XML,
  EXEMPLO_TABELA_CSV,
} from './glosa-exemplo.js'

test('parseValor aceita formatos BR e TISS', () => {
  assert.equal(parseValor('1.234,56'), 1234.56)
  assert.equal(parseValor('1234.56'), 1234.56)
  assert.equal(parseValor('R$ 220,00'), 220)
  assert.equal(parseValor(''), 0)
  assert.equal(parseValor(undefined), 0)
})

test('parser de guias TISS extrai guias, procedimentos e ignora beneficiário', () => {
  const guias = parseGuiasTiss(EXEMPLO_GUIAS_XML, 'guias.xml')
  assert.equal(guias.length, 4)
  const g1001 = guias.find((g) => g.numeroGuiaPrestador === 'G1001')!
  assert.equal(g1001.tipoGuia, 'sp-sadt')
  assert.equal(g1001.valorTotal, 180)
  assert.equal(g1001.procedimentos[0].codigoTuss, '40901106')
  const consulta = guias.find((g) => g.numeroGuiaPrestador === 'G1003')!
  assert.equal(consulta.tipoGuia, 'consulta')
  assert.equal(consulta.procedimentos[0].codigoTuss, '10101012')
  // LGPD: nenhum dado do beneficiário entra na estrutura
  assert.ok(!JSON.stringify(guias).includes('PACIENTE FICTICIO'))
  assert.ok(!JSON.stringify(guias).includes('0000000000000000'))
})

test('parser de demonstrativo TISS extrai glosas com motivo', () => {
  const itens = parseDemonstrativoTiss(EXEMPLO_DEMONSTRATIVO_XML, 'demo.xml')
  assert.equal(itens.length, 3)
  const g1002 = itens.find((i) => i.numeroGuiaPrestador === 'G1002')!
  assert.equal(g1002.valorGlosado, 650)
  assert.equal(g1002.glosas[0].codigo, '1402')
  assert.match(g1002.glosas[0].descricao!, /autorizacao/)
})

test('parser de tabela e demonstrativo CSV (ponto e vírgula, decimal BR)', () => {
  const tabela = parseTabelaCsv(EXEMPLO_TABELA_CSV)
  assert.equal(tabela.length, 4)
  assert.equal(tabela[0].valorContratado, 220)
  const demo = parseDemonstrativoCsv(
    'guia;operadora;valor_apresentado;valor_liberado;codigo_glosa;descricao_glosa\nG9;Op X;100,00;0,00;999;Cobranca em duplicidade'
  )
  assert.equal(demo.length, 1)
  assert.equal(demo[0].valorGlosado, 100)
})

test('classificação de glosa separa recuperável, legítima e erro da clínica', () => {
  assert.equal(classificarGlosa('3001', 'Valor divergente da tabela').categoria, 'recuperavel_provavel')
  assert.equal(classificarGlosa(undefined, 'Cobranca em duplicidade').categoria, 'glosa_legitima')
  assert.equal(classificarGlosa(undefined, 'Procedimento nao contratado').categoria, 'glosa_legitima')
  assert.equal(classificarGlosa(undefined, 'Apresentacao fora do prazo').categoria, 'erro_clinica')
  assert.equal(classificarGlosa(undefined, 'Codigo TUSS invalido').categoria, 'erro_clinica')
  assert.equal(classificarGlosa(undefined, 'Sem autorizacao previa').categoria, 'depende_documento')
  assert.equal(classificarGlosa(undefined, 'Motivo estranho xyz').categoria, 'inconclusivo')
  assert.equal(classificarGlosa(undefined, undefined).categoria, 'inconclusivo')
})

test('motor completo com o exemplo: totais, categorias e pendência', () => {
  const guias = parseGuiasTiss(EXEMPLO_GUIAS_XML, 'guias.xml')
  const demo = parseDemonstrativoTiss(EXEMPLO_DEMONSTRATIVO_XML, 'demo.xml')
  const tabela = parseTabelaCsv(EXEMPLO_TABELA_CSV)
  const rel = analisarGlosa(guias, demo, tabela)

  assert.equal(rel.totais.guiasAnalisadas, 4)
  assert.equal(rel.totais.faturado, 1030)
  assert.equal(rel.totais.liberado, 300)
  assert.equal(rel.totais.glosado, 680)
  // G1001 cobrado abaixo da tabela (40) + G1003 glosa de valor (30)
  assert.equal(rel.totais.recuperavelEstimado, 70)
  assert.equal(rel.totais.percentualRecuperavel, 6.8)
  // G1002 sem autorização: depende de documento, NÃO entra no recuperável
  assert.equal(rel.totais.dependeDocumento, 650)
  // G1004 enviada sem retorno
  assert.equal(rel.totais.pendenteSemDemonstrativo, 50)
  assert.ok(rel.achados.some((a) => a.tipo === 'guia_sem_demonstrativo' && a.guia === 'G1004'))
  assert.ok(rel.porMotivoGlosa.length >= 2)
})

test('cobrado acima da tabela vira glosa legítima, não recuperável', () => {
  const guias = parseGuiasTiss(EXEMPLO_GUIAS_XML)
  const tabela = parseTabelaCsv('codigo_tuss;valor_contratado\n40901106;100,00')
  const rel = analisarGlosa(guias, [], tabela)
  const acima = rel.achados.find((a) => a.tipo === 'cobrado_acima_tabela')
  assert.ok(acima)
  assert.equal(acima!.categoria, 'glosa_legitima')
  assert.equal(acima!.valor, 80)
  assert.ok(rel.avisos.some((a) => a.includes('demonstrativo')))
})

test('CSV do relatório é auditável e sem dado de paciente', () => {
  const rel = analisarGlosa(
    parseGuiasTiss(EXEMPLO_GUIAS_XML, 'guias.xml'),
    parseDemonstrativoTiss(EXEMPLO_DEMONSTRATIVO_XML, 'demo.xml'),
    parseTabelaCsv(EXEMPLO_TABELA_CSV)
  )
  const csv = relatorioParaCsv(rel)
  assert.match(csv, /Recuperável provável/)
  assert.ok(!csv.includes('PACIENTE FICTICIO'))
})
