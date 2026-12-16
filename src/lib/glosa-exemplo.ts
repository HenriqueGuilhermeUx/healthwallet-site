// Arquivos de exemplo FICTÍCIOS no padrão TISS, para testar o motor de
// glosa sem dado real de nenhuma clínica ou paciente.

export const EXEMPLO_GUIAS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas">
  <ans:cabecalho>
    <ans:identificacaoTransacao><ans:tipoTransacao>ENVIO_LOTE_GUIAS</ans:tipoTransacao></ans:identificacaoTransacao>
    <ans:origem><ans:identificacaoPrestador><ans:codigoPrestadorNaOperadora>123456</ans:codigoPrestadorNaOperadora></ans:identificacaoPrestador></ans:origem>
    <ans:destino><ans:registroANS>999999</ans:registroANS></ans:destino>
  </ans:cabecalho>
  <ans:prestadorParaOperadora>
    <ans:loteGuias>
      <ans:numeroLote>202611</ans:numeroLote>
      <ans:guiasTISS>
        <ans:guiaSP-SADT>
          <ans:cabecalhoGuia>
            <ans:registroANS>999999</ans:registroANS>
            <ans:numeroGuiaPrestador>G1001</ans:numeroGuiaPrestador>
          </ans:cabecalhoGuia>
          <ans:dadosBeneficiario>
            <ans:numeroCarteira>0000000000000000</ans:numeroCarteira>
            <ans:nomeBeneficiario>PACIENTE FICTICIO</ans:nomeBeneficiario>
          </ans:dadosBeneficiario>
          <ans:dadosAtendimento><ans:dataAtendimento>2026-11-03</ans:dataAtendimento></ans:dadosAtendimento>
          <ans:procedimentosExecutados>
            <ans:procedimentoExecutado>
              <ans:dataExecucao>2026-11-03</ans:dataExecucao>
              <ans:procedimento>
                <ans:codigoTabela>22</ans:codigoTabela>
                <ans:codigoProcedimento>40901106</ans:codigoProcedimento>
                <ans:descricaoProcedimento>Ultrassonografia abdominal total</ans:descricaoProcedimento>
              </ans:procedimento>
              <ans:quantidadeExecutada>1</ans:quantidadeExecutada>
              <ans:valorUnitario>180.00</ans:valorUnitario>
              <ans:valorTotal>180.00</ans:valorTotal>
            </ans:procedimentoExecutado>
          </ans:procedimentosExecutados>
          <ans:valorTotal><ans:valorTotalGeral>180.00</ans:valorTotalGeral></ans:valorTotal>
        </ans:guiaSP-SADT>
        <ans:guiaSP-SADT>
          <ans:cabecalhoGuia>
            <ans:registroANS>999999</ans:registroANS>
            <ans:numeroGuiaPrestador>G1002</ans:numeroGuiaPrestador>
          </ans:cabecalhoGuia>
          <ans:dadosAtendimento><ans:dataAtendimento>2026-11-04</ans:dataAtendimento></ans:dadosAtendimento>
          <ans:procedimentosExecutados>
            <ans:procedimentoExecutado>
              <ans:procedimento>
                <ans:codigoProcedimento>41001010</ans:codigoProcedimento>
                <ans:descricaoProcedimento>Tomografia computadorizada de cranio</ans:descricaoProcedimento>
              </ans:procedimento>
              <ans:quantidadeExecutada>1</ans:quantidadeExecutada>
              <ans:valorUnitario>650.00</ans:valorUnitario>
              <ans:valorTotal>650.00</ans:valorTotal>
            </ans:procedimentoExecutado>
          </ans:procedimentosExecutados>
          <ans:valorTotal><ans:valorTotalGeral>650.00</ans:valorTotalGeral></ans:valorTotal>
        </ans:guiaSP-SADT>
        <ans:guiaConsulta>
          <ans:cabecalhoGuia>
            <ans:registroANS>999999</ans:registroANS>
            <ans:numeroGuiaPrestador>G1003</ans:numeroGuiaPrestador>
          </ans:cabecalhoGuia>
          <ans:dadosAtendimento>
            <ans:dataAtendimento>2026-11-05</ans:dataAtendimento>
            <ans:procedimento>
              <ans:codigoProcedimento>10101012</ans:codigoProcedimento>
            </ans:procedimento>
            <ans:valorProcedimento>150.00</ans:valorProcedimento>
          </ans:dadosAtendimento>
        </ans:guiaConsulta>
        <ans:guiaSP-SADT>
          <ans:cabecalhoGuia>
            <ans:registroANS>999999</ans:registroANS>
            <ans:numeroGuiaPrestador>G1004</ans:numeroGuiaPrestador>
          </ans:cabecalhoGuia>
          <ans:dadosAtendimento><ans:dataAtendimento>2026-11-06</ans:dataAtendimento></ans:dadosAtendimento>
          <ans:procedimentosExecutados>
            <ans:procedimentoExecutado>
              <ans:procedimento>
                <ans:codigoProcedimento>40304361</ans:codigoProcedimento>
                <ans:descricaoProcedimento>Hemograma completo</ans:descricaoProcedimento>
              </ans:procedimento>
              <ans:quantidadeExecutada>2</ans:quantidadeExecutada>
              <ans:valorUnitario>25.00</ans:valorUnitario>
              <ans:valorTotal>50.00</ans:valorTotal>
            </ans:procedimentoExecutado>
          </ans:procedimentosExecutados>
          <ans:valorTotal><ans:valorTotalGeral>50.00</ans:valorTotalGeral></ans:valorTotal>
        </ans:guiaSP-SADT>
      </ans:guiasTISS>
    </ans:loteGuias>
  </ans:prestadorParaOperadora>
</ans:mensagemTISS>`

export const EXEMPLO_DEMONSTRATIVO_XML = `<?xml version="1.0" encoding="UTF-8"?>
<ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas">
  <ans:cabecalho>
    <ans:origem><ans:registroANS>999999</ans:registroANS></ans:origem>
  </ans:cabecalho>
  <ans:operadoraParaPrestador>
    <ans:demonstrativosRetorno>
      <ans:demonstrativoAnaliseConta>
        <ans:relacaoGuias>
          <ans:guiaAnalise>
            <ans:numeroGuiaPrestador>G1001</ans:numeroGuiaPrestador>
            <ans:valorApresentado>180.00</ans:valorApresentado>
            <ans:valorProcessado>180.00</ans:valorProcessado>
            <ans:valorLiberado>180.00</ans:valorLiberado>
            <ans:valorGlosa>0.00</ans:valorGlosa>
          </ans:guiaAnalise>
          <ans:guiaAnalise>
            <ans:numeroGuiaPrestador>G1002</ans:numeroGuiaPrestador>
            <ans:valorApresentado>650.00</ans:valorApresentado>
            <ans:valorProcessado>650.00</ans:valorProcessado>
            <ans:valorLiberado>0.00</ans:valorLiberado>
            <ans:valorGlosa>650.00</ans:valorGlosa>
            <ans:relacaoGlosaGuia>
              <ans:glosaGuia>
                <ans:tipoGlosa>2</ans:tipoGlosa>
                <ans:codigoGlosa>1402</ans:codigoGlosa>
                <ans:descricaoGlosa>Procedimento sem autorizacao previa</ans:descricaoGlosa>
                <ans:valorGlosa>650.00</ans:valorGlosa>
              </ans:glosaGuia>
            </ans:relacaoGlosaGuia>
          </ans:guiaAnalise>
          <ans:guiaAnalise>
            <ans:numeroGuiaPrestador>G1003</ans:numeroGuiaPrestador>
            <ans:valorApresentado>150.00</ans:valorApresentado>
            <ans:valorLiberado>120.00</ans:valorLiberado>
            <ans:valorGlosa>30.00</ans:valorGlosa>
            <ans:relacaoGlosaGuia>
              <ans:glosaGuia>
                <ans:codigoGlosa>3001</ans:codigoGlosa>
                <ans:descricaoGlosa>Valor divergente da tabela contratada</ans:descricaoGlosa>
                <ans:valorGlosa>30.00</ans:valorGlosa>
              </ans:glosaGuia>
            </ans:relacaoGlosaGuia>
          </ans:guiaAnalise>
        </ans:relacaoGuias>
      </ans:demonstrativoAnaliseConta>
    </ans:demonstrativosRetorno>
  </ans:operadoraParaPrestador>
</ans:mensagemTISS>`

export const EXEMPLO_TABELA_CSV = `codigo_tuss;descricao;valor_contratado;operadora
40901106;Ultrassonografia abdominal total;220,00;Operadora Exemplo
41001010;Tomografia computadorizada de cranio;650,00;Operadora Exemplo
10101012;Consulta em consultorio;150,00;Operadora Exemplo
40304361;Hemograma completo;25,00;Operadora Exemplo`
