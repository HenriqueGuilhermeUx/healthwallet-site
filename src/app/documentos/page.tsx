/**
 * "Documentos e assinaturas" dentro do MyDataMed (frente D) — UI minima,
 * sem marca DocWallet (reconciliado c/ contrato real #41). Com a flag desligada a rota responde como
 * indisponivel e nao aparece em nenhum menu (nenhum menu foi tocado).
 */
import { DOCWALLET_PLAN_LIMITS, docWalletHiddenEnabled } from "@/lib/docwallet-service";

export default function DocumentosPage() {
  if (!docWalletHiddenEnabled()) {
    return (
      <main style={{ padding: 24 }}>
        <h1>Documentos e assinaturas</h1>
        <p>Em breve no seu consultorio.</p>
      </main>
    );
  }
  return (
    <main style={{ padding: 24 }}>
      <h1>Documentos e assinaturas</h1>
      <p>Receitas, atestados, termos e contratos do consultorio, com assinatura
        eletronica ou ICP-Brasil (ICP exige o PDF original) e trilha de
        evidencias. A franquia e por profissional, conforme o seu plano;
        ao acabar, o envio e bloqueado ate o proximo mes ou upgrade.</p>
      <h2>Franquia mensal do seu plano</h2>
      <ul>
        {Object.entries(DOCWALLET_PLAN_LIMITS).map(([plan, l]) => (
          <li key={plan}>{plan}: {l.documents} documentos, {l.electronicSignatures} assinaturas
            eletronicas, {l.icpSignatures} ICP-Brasil</li>
        ))}
      </ul>
      {/* TODO: listagem e local (backend #41 nao tem GET de lista; so GET por id). */}
    </main>
  );
}
