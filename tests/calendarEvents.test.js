import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getCalendarDayEvents,
  getCalendarReservations,
  getReservationCheckoutDate,
  getReservationNightCount,
} from '../src/utils/calendarEvents.js'

const visits = [
  { id: 'visit', propertyId: 'house-a', startDate: '2026-11-02', endDate: '2026-11-04' },
  { id: 'block', propertyId: 'house-a', eventKind: 'block', startDate: '2026-11-06', endDate: '2026-11-06' },
  { id: 'rental', propertyId: 'house-b', type: 'rental', startDate: '2026-11-05', endDate: '2026-11-07' },
  { id: 'invalid', propertyId: 'house-a', startDate: '2026-11-08' },
]
const birthdays = {
  '11-05': [{ name: 'Birthday', propertyId: 'house-a' }, { name: 'Other', propertyId: 'house-b' }],
}

test('includes every day of visits and blocks, including both endpoints', () => {
  for (const date of ['2026-11-02', '2026-11-03', '2026-11-04']) {
    assert.deepEqual(getCalendarDayEvents(date, visits, birthdays, 'house-a').dayVisits.map(v => v.id), ['visit'])
  }
  assert.deepEqual(getCalendarDayEvents('2026-11-06', visits, birthdays, 'house-a').dayVisits.map(v => v.id), ['block'])
  assert.deepEqual(getCalendarDayEvents('2026-11-08', visits, birthdays, 'house-a').dayVisits, [])
})

test('filters by house, includes rentals, and leaves unrelated days available', () => {
  assert.deepEqual(getCalendarDayEvents('2026-11-06', visits, birthdays, 'house-b').dayVisits.map(v => v.id), ['rental'])
  assert.deepEqual(getCalendarDayEvents('2026-11-06', visits, birthdays, '').dayVisits.map(v => v.id), ['block', 'rental'])
  assert.deepEqual(getCalendarDayEvents('2026-11-09', visits, birthdays, 'house-a'), { dayVisits: [], dayBirthdays: [] })
})

test('includes recurring birthdays only for the selected house', () => {
  const events = getCalendarDayEvents('2027-11-05', visits, birthdays, 'house-a')
  assert.deepEqual(events.dayVisits, [])
  assert.deepEqual(events.dayBirthdays.map(b => b.name), ['Birthday'])
})

test('gets selected-house visits overlapping the report range and excludes blocks', () => {
  const reservations = [
    { id: 'inside', propertyId: 'house-a', type: 'rental', startDate: '2026-11-10', endDate: '2026-11-12' },
    { id: 'crossing-start', propertyId: 'house-a', type: 'rental', startDate: '2026-10-30', endDate: '2026-11-02' },
    { id: 'crossing-end', propertyId: 'house-a', type: 'rental', startDate: '2026-11-29', endDate: '2026-12-03' },
    { id: 'owner-visit', propertyId: 'house-a', type: 'owner', startDate: '2026-11-08', endDate: '2026-11-09' },
    { id: 'block', propertyId: 'house-a', type: 'rental', eventKind: 'block', startDate: '2026-11-15', endDate: '2026-11-16' },
    { id: 'other-house', propertyId: 'house-b', type: 'rental', startDate: '2026-11-05', endDate: '2026-11-06' },
    { id: 'invalid', propertyId: 'house-a', type: 'rental', startDate: '2026-11-20', endDate: '2026-11-19' },
  ]

  assert.deepEqual(
    getCalendarReservations(reservations, 'house-a', '2026-11-01', '2026-11-30').map(visit => visit.id),
    ['crossing-start', 'owner-visit', 'inside', 'crossing-end'],
  )
  assert.deepEqual(
    getCalendarReservations(reservations, 'house-a', '2026-11-08', '2026-11-20').map(visit => visit.id),
    ['owner-visit', 'inside'],
  )
})

test('gets the checkout date and number of reservation nights', () => {
  assert.equal(getReservationCheckoutDate({
    endDate: '2026-11-12',
    lodgifyEndDateExclusive: '2026-11-13',
  }), '2026-11-13')
  assert.equal(getReservationCheckoutDate({ endDate: '2026-11-12' }), '2026-11-12')
  assert.equal(getReservationNightCount('2026-11-10', '2026-11-13'), 3)
  assert.equal(getReservationNightCount('2026-99-99', '2026-11-13'), '')
  assert.equal(getReservationNightCount('2026-11-14', '2026-11-13'), '')
})
