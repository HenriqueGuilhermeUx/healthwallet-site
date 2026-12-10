#!/usr/bin/env node
/**
 * Verificação da integração DocWallet (MyDataMed) — SEM dependências.
 * Copiar para healthwallet-site/scripts/verify-docwallet.mjs e rodar:
 *
 *   node scripts/verify-docwallet.mjs
 *     -> só checa /api/health + /api/icp-signature/config (públicos).
 *        Não precisa de credencial e não cria nada.
 *
 *   DOCWALLET_API_URL=https://docwallet-backend.onrender.com \
 *     node scripts/verify-docwallet.mjs --login
 *     -> exige DOCWALLET_SERVICE_EMAIL e DOCWALLET_SERVICE_PASSWORD no
 *        ambiente; faz login e lista as assinaturas (só leitura).
 *
 *   ... --login --create-test
 *     -> cria UM request de teste (título "TESTE MyDataMed — apagar",
 *        parte = a própria conta de serviço) e CANCELA em seguida.
 *        Só rode com a conta de serviço e fora de horário de uso.
 *
 * O script NUNCA imprime senha/token. Saída 0 = ok; 1 = falha.
 * Variáveis lidas do ambiente (ou de .env.local se existir na raiz do repo):
 *   DOCWALLET_API_URL, DOCWALLET_PUBLIC_URL,
 *   DOCWALLET_SERVICE_EMAIL, DOCWALLET_SERVICE_PASSWORD
 */

import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envLocal = join(root, '.env.local');
if (existsSync(envLocal)) {
  for (const line of readFileSync(envLocal, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const API = (process.env.DOCWALLET_API_URL || 'https://docwallet-backend.onrender.com').replace(/\/$/, '');
const PUBLIC_URL = (process.env.DOCWALLET_PUBLIC_URL || 'https://docwallet.netlify.app').replace(/\/$/, '');
const args = new Set(process.argv.slice(2));
const doLogin = args.has('--login') || args.has('--create-test');
const doCreateTest = args.has('--create-test');

let failures = 0;
const ok = (msg) => console.log(`  ✅ ${msg}`);
const bad = (msg) => { failures += 1; console.log(`  ❌ ${msg}`); };
const info = (msg) => console.log(`  ℹ️  ${msg}`);

async function get(path) {
  const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* texto puro */ }
  return { res, json, text };
}

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, {
    method: 'POST', headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* texto puro */ }
  return { res, json, text };
}

console.log(`DocWallet API: ${API}`);
console.log(`DocWallet público: ${PUBLIC_URL}\n`);

console.log('[1] /api/health (público)');
try {
  const { res, json } = await get('/api/health');
  if (res.ok && json?.status === 'online') {
    ok(`online — database=${json.database} network=${json.network} version=${json.version || 'n/d'}`);
  } else {
    bad(`health respondeu ${res.status}: ${JSON.stringify(json)}`);
  }
} catch (e) { bad(`não alcançou /api/health: ${e.message}`); }

console.log('[2] /api/icp-signature/config (público)');
try {
  const { res, json } = await get('/api/icp-signature/config');
  if (res.ok) {
    ok(`enabled=${json.enabled} configured=${json.configured} provider=${json.provider} mode=${json.mode}`);
    if (!json.enabled || !json.configured) {
      info('ICP-Brasil DESABILITADO no DocWallet — controlados continuam no ClickSign (esperado).');
    } else {
      info('ICP-Brasil habilitado — reavaliar a regra de bloqueio de controlados.');
    }
  } else {
    bad(`icp config respondeu ${res.status}`);
  }
} catch (e) { bad(`não alcançou /api/icp-signature/config: ${e.message}`); }

let token = null;
if (doLogin) {
  console.log('[3] login da conta de serviço (POST /api/auth/login)');
  const email = (process.env.DOCWALLET_SERVICE_EMAIL || '').trim();
  const password = process.env.DOCWALLET_SERVICE_PASSWORD || '';
  if (!email || !password) {
    bad('defina DOCWALLET_SERVICE_EMAIL e DOCWALLET_SERVICE_PASSWORD no ambiente ou no .env.local');
  } else {
    try {
      const { res, json } = await post('/api/auth/login', { email, password });
      if (res.ok && json?.success !== false && (json?.session || json?.token)) {
        token = json.session || json.token;
        ok(`login ok — usuário ${json.user?.email || email} (token NÃO impresso)`);
      } else {
        bad(`login falhou (${res.status}): ${json?.error || 'sem sessão'}`);
      }
    } catch (e) { bad(`login falhou: ${e.message}`); }
  }

  if (token) {
    console.log('[4] GET /api/signatures (só leitura)');
    try {
      const res = await fetch(`${API}/api/signatures`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success !== false) {
        ok(`lista ok — ${(json.requests || []).length} request(s) na conta de serviço`);
      } else {
        bad(`listagem falhou (${res.status}): ${json?.error || ''}`);
      }
    } catch (e) { bad(`listagem falhou: ${e.message}`); }
  }
}

if (doCreateTest) {
  console.log('[5] criar + cancelar request de TESTE');
  if (!token) {
    bad('sem token — pulei o teste de criação');
  } else {
    try {
      const email = (process.env.DOCWALLET_SERVICE_EMAIL || '').trim();
      const { res, json } = await post('/api/signatures/request', {
        title: 'TESTE MyDataMed — apagar',
        contract_content: 'Teste de integração MyDataMed → DocWallet. Documento de teste, sem validade.',
        parties: [{ name: 'Teste MyDataMed', email }],
      }, token);
      if (!res.ok || json?.success === false || !json?.request?.id) {
        bad(`criação falhou (${res.status}): ${json?.error || 'sem request'}`);
      } else {
        const reqId = json.request.id;
        const code = json.request.parties?.[0]?.code;
        ok(`request criado id=${reqId} sign_url=${PUBLIC_URL}/sign/${code}`);
        const cancel = await post(`/api/signatures/${reqId}/cancel`, {}, token);
        if (cancel.res.ok) ok(`request de teste cancelado (${reqId})`);
        else bad(`não consegui cancelar o teste (${cancel.res.status}) — cancele manualmente no DocWallet`);
      }
    } catch (e) { bad(`teste de criação falhou: ${e.message}`); }
  }
}

console.log(failures === 0 ? '\n✅ Verificação OK' : `\n❌ Verificação com ${failures} falha(s)`);
process.exit(failures === 0 ? 0 : 1);
