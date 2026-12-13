/**
 * Regressão: renderToBuffer exige <Document> na raiz.
 * Sem o wrapper, o layout do @react-pdf/renderer quebra com
 * "Cannot read properties of undefined (reading 'height')" — foi o erro
 * visto ao assinar a receita fictícia 1 via DocWallet em 13/12/2026.
 *
 * Rodar (compila o .tsx antes, como o test:modo faz):
 *   npx tsc src/lib/pdf.tsx src/lib/pdf.test.ts \
 *     --outDir "$HOME/.cache/pdf-test-build" --rootDir src/lib \
 *     --jsx react-jsx --module nodenext --target es2022 \
 *     --skipLibCheck --esModuleInterop --noEmit false \
 *   && node --test "$HOME/.cache/pdf-test-build/pdf.test.js"
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renderReceitaPdf, renderPedidoExamePdf } from './pdf.js';

function assertPdf(buffer: Buffer) {
  assert.ok(buffer.length > 0, 'PDF não pode ser vazio');
  assert.equal(buffer.subarray(0, 5).toString('latin1'), '%PDF-');
}

describe('geração de PDF (raiz <Document>)', () => {
  it('renderReceitaPdf gera PDF válido', async () => {
    const buffer = await renderReceitaPdf({
      id: 1,
      tipo: 'simples',
      data_emissao: '2026-12-13T03:00:00.000Z',
      texto_cabecalho: 'TESTE FICTICIO',
      texto_rodape: null,
      cid_principal: null,
      profissional: {
        full_name: 'Dra. Exemplo',
        professional_type: 'medico',
        professional_register: '000000',
        register_state: 'SP',
        specialty: null,
      },
      paciente: { full_name: 'Paciente de Teste', cpf: null, birth_date: null },
      itens: [
        {
          posologia: '1 comprimido ao dia (teste fictício)',
          quantidade: 1,
          duracao_dias: 1,
          via_administracao: 'oral',
          observacoes: null,
          medicamento: {
            nome_comercial: 'Medicamento de Teste',
            principio_ativo: 'exemplo',
            concentracao: '5 mg',
            forma_farmaceutica: 'comprimido',
            laboratorio: null,
            tarja: null,
            registro_ms: null,
          },
        },
      ],
    });
    assertPdf(buffer);
  });

  it('renderPedidoExamePdf gera PDF válido', async () => {
    const buffer = await renderPedidoExamePdf({
      pedido: {
        id: 1,
        cid_principal: null,
        cid_secundario: null,
        texto_clinico: 'Teste fictício',
        data_emissao: '2026-12-13T03:00:00.000Z',
        status: 'rascunho',
      },
      itens: [
        {
          id: 1,
          exame_id: 1,
          observacoes: null,
          exame: { codigo_tuss: '00000000', descricao: 'Exame de teste', categoria: null },
        },
      ],
      paciente: { full_name: 'Paciente de Teste', birth_date: null, gender: null, blood_type: null },
      medico: {
        full_name: 'Dra. Exemplo',
        professional_register: '000000',
        register_state: 'SP',
        professional_type: 'medico',
        specialty: null,
      },
    });
    assertPdf(buffer);
  });
});
