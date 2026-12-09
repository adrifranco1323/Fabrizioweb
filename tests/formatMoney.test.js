import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatMoney } from '../src/utils/formatMoney.js'

test('formats monetary values with exactly two decimal places', () => {
  assert.equal(formatMoney(123.456), '123.46')
  assert.equal(formatMoney(123.454), '123.45')
  assert.equal(formatMoney(123.4), '123.40')
  assert.equal(formatMoney(1234), '1,234.00')
  assert.equal(formatMoney(-42.567), '-42.57')
  assert.equal(formatMoney('42.567'), '42.57')
  assert.equal(formatMoney(0), '0.00')
})
