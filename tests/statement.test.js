import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computePropertyStatement, hasValidDate, splitByPeriod, sumUSD } from '../src/utils/statement.js'
import { computeAccountStatement } from '../src/utils/sharedAccounts.js'

const period = { startDate: '2026-11-01', endDate: '2026-11-30' }

test('hasValidDate only accepts YYYY-MM-DD strings', () => {
  assert.equal(hasValidDate({ date: '2026-11-05' }), true)
  for (const date of [undefined, null, '', '5/11/2026', '2026-11-5', 20261105]) {
    assert.equal(hasValidDate({ date }), false, `date ${date}`)
  }
})

test('splitByPeriod puts each movement in exactly one bucket, endpoints included', () => {
  const items = [
    { id: 'old', date: '2026-10-31' },
    { id: 'first', date: '2026-11-01' },
    { id: 'last', date: '2026-11-30' },
    { id: 'future', date: '2026-12-01' },
    { id: 'none' },
  ]
  const { before, period: inPeriod, undated } = splitByPeriod(items, period.startDate, period.endDate)
  assert.deepEqual(before.map(i => i.id), ['old'])
  assert.deepEqual(inPeriod.map(i => i.id), ['first', 'last'])
  assert.deepEqual(undated.map(i => i.id), ['none'])
})

test('period movements are sorted by date', () => {
  const items = [{ id: 'b', date: '2026-11-20' }, { id: 'a', date: '2026-11-02' }]
  assert.deepEqual(splitByPeriod(items, period.startDate, period.endDate).period.map(i => i.id), ['a', 'b'])
})

test('sumUSD ignores missing or invalid amounts', () => {
  assert.equal(sumUSD([{ amountUSD: 10 }, { amountUSD: '5.5' }, {}, { amountUSD: 'abc' }]), 15.5)
})

test('property statement: undated movements never affect any period or balance', () => {
  const incomes = [
    { id: 'i-old', date: '2026-10-10', amountUSD: 1000 },
    { id: 'i-now', date: '2026-11-10', amountUSD: 500 },
    { id: 'i-undated', amountUSD: 999 },
  ]
  const expenses = [
    { id: 'e-old', date: '2026-10-15', amountUSD: 300 },
    { id: 'e-now', date: '2026-11-15', amountUSD: 200 },
    { id: 'e-undated', date: '', amountUSD: 777 },
  ]
  const nov = computePropertyStatement({ incomes, expenses, ...period })
  assert.equal(nov.openingBalanceUSD, 700)
  assert.deepEqual(nov.periodIncomes.map(i => i.id), ['i-now'])
  assert.deepEqual(nov.periodExpenses.map(i => i.id), ['e-now'])
  assert.deepEqual(nov.undatedIncomes.map(i => i.id), ['i-undated'])
  assert.deepEqual(nov.undatedExpenses.map(i => i.id), ['e-undated'])
})

test('property statement: closing balance of one month equals opening balance of the next', () => {
  const incomes = [{ date: '2026-10-05', amountUSD: 100 }, { date: '2026-11-05', amountUSD: 50 }, { amountUSD: 40 }]
  const expenses = [{ date: '2026-11-20', amountUSD: 30 }, { amountUSD: 25 }]
  const nov = computePropertyStatement({ incomes, expenses, ...period })
  const closingNov = nov.openingBalanceUSD + sumUSD(nov.periodIncomes) - sumUSD(nov.periodExpenses)
  const dec = computePropertyStatement({ incomes, expenses, startDate: '2026-12-01', endDate: '2026-12-31' })
  assert.equal(closingNov, 120)
  assert.equal(dec.openingBalanceUSD, closingNov)
})

test('shared account statement groups houses and excludes undated movements', () => {
  const account = { id: 'acc', propertyIds: ['h1', 'h2'] }
  const statement = computeAccountStatement({
    account,
    incomes: [
      { accountId: 'acc', date: '2026-10-01', amountUSD: 1000 },
      { accountId: 'acc', date: '2026-11-01', amountUSD: 400 },
      { accountId: 'other', date: '2026-11-01', amountUSD: 9999 },
      { accountId: 'acc', amountUSD: 123 },
    ],
    houseIncomes: [{ propertyId: 'h2', date: '2026-11-03', amountUSD: 100 }],
    expenses: [
      { propertyId: 'h1', date: '2026-10-20', amountUSD: 200 },
      { propertyId: 'h1', date: '2026-11-10', amountUSD: 50 },
      { propertyId: 'h2', date: '2026-11-11', amountUSD: 70 },
      { propertyId: 'h3', date: '2026-11-11', amountUSD: 5000 },
      { propertyId: 'h2', amountUSD: 456 },
    ],
    ...period,
  })
  assert.equal(statement.openingBalanceUSD, 800)
  assert.equal(statement.totalIncomeUSD, 500)
  assert.equal(statement.totalExpenseUSD, 120)
  assert.equal(statement.netPeriodBalanceUSD, 380)
  assert.equal(statement.accumulatedBalanceUSD, 1180)
  assert.equal(statement.undatedCount, 2)
  assert.deepEqual(statement.expensesByProperty.map(g => [g.propertyId, g.totalUSD]), [['h1', 50], ['h2', 70]])
})
