import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  normalizeWooviApiBaseUrl,
  normalizeWooviChargeUrl,
  normalizeWooviUrl,
} from './woovi.js'

test('default atual nao muda', () => {
  assert.equal(normalizeWooviChargeUrl(), 'https://api.woovi.com/api/v1/charge')
  assert.equal(normalizeWooviApiBaseUrl(), 'https://api.woovi.com/api/v1')
  assert.equal(
    normalizeWooviChargeUrl('https://api.woovi.com/api/v1/charge'),
    'https://api.woovi.com/api/v1/charge',
  )
})

test('caminho antigo /api/openpix/v1 vira /api/v1', () => {
  assert.equal(
    normalizeWooviChargeUrl('https://api.woovi.com/api/openpix/v1/charge'),
    'https://api.woovi.com/api/v1/charge',
  )
  assert.equal(
    normalizeWooviApiBaseUrl('https://api.woovi.com/api/openpix/v1'),
    'https://api.woovi.com/api/v1',
  )
})

test('dominio openpix antigo vira woovi', () => {
  assert.equal(
    normalizeWooviChargeUrl('https://api.openpix.com.br/api/openpix/v1/charge'),
    'https://api.woovi.com/api/v1/charge',
  )
  assert.equal(
    normalizeWooviApiBaseUrl('https://api.openpix.com.br/api/v1/'),
    'https://api.woovi.com/api/v1',
  )
  assert.equal(
    normalizeWooviUrl('https://api.openpix.com/api/v1/charge'),
    'https://api.woovi.com/api/v1/charge',
  )
})

test('sandbox e preservado, nunca vira producao', () => {
  assert.equal(
    normalizeWooviChargeUrl('https://api.woovi-sandbox.com/api/openpix/v1/charge'),
    'https://api.woovi-sandbox.com/api/v1/charge',
  )
  assert.equal(
    normalizeWooviApiBaseUrl('https://api.woovi-sandbox.com/api/v1'),
    'https://api.woovi-sandbox.com/api/v1',
  )
  assert.equal(
    normalizeWooviChargeUrl('https://api.openpix-sandbox.com.br/api/openpix/v1/charge'),
    'https://api.woovi-sandbox.com/api/v1/charge',
  )
})

test('env so com host ou so com base completa o caminho', () => {
  assert.equal(normalizeWooviApiBaseUrl('https://api.woovi.com'), 'https://api.woovi.com/api/v1')
  assert.equal(
    normalizeWooviChargeUrl('https://api.woovi-sandbox.com'),
    'https://api.woovi-sandbox.com/api/v1/charge',
  )
  assert.equal(
    normalizeWooviChargeUrl('https://api.openpix.com.br/api/v1'),
    'https://api.woovi.com/api/v1/charge',
  )
  // URL completa de charge colada na env de base nao duplica /charge.
  assert.equal(
    normalizeWooviApiBaseUrl('https://api.woovi.com/api/openpix/v1/charge'),
    'https://api.woovi.com/api/v1',
  )
})

test('host de proxy proprio nao e reescrito, caminho legado e corrigido', () => {
  assert.equal(
    normalizeWooviChargeUrl('https://pix.exemplo.com.br/api/openpix/v1/charge'),
    'https://pix.exemplo.com.br/api/v1/charge',
  )
})

test('caminho legitimo /openpix/... nao e tocado', () => {
  assert.equal(
    normalizeWooviUrl('https://api.woovi.com/openpix/charge/brcode/image/abc.png'),
    'https://api.woovi.com/openpix/charge/brcode/image/abc.png',
  )
})
