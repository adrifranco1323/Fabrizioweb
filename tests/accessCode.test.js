import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateAccessCode } from '../src/utils/accessCode.js'

test('access codes have 8 unambiguous characters', () => {
  for (let i = 0; i < 500; i++) {
    assert.match(generateAccessCode(), /^[A-HJ-NP-Z2-9]{8}$/)
  }
})

test('access codes are not repeated in practice', () => {
  const codes = new Set(Array.from({ length: 1000 }, generateAccessCode))
  assert.ok(codes.size > 990)
})
