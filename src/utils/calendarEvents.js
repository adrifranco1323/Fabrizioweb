export function getCalendarDayEvents(iso, visits, birthdaysByMonthDay, propertyId) {
  const dayVisits = visits.filter(visit =>
    visit.startDate && visit.endDate && iso >= visit.startDate && iso <= visit.endDate &&
    (!propertyId || visit.propertyId === propertyId)
  )
  const dayBirthdays = (birthdaysByMonthDay[iso.slice(5)] || []).filter(birthday =>
    !propertyId || birthday.propertyId === propertyId
  )
  return { dayVisits, dayBirthdays }
}

export function getCalendarReservations(visits, propertyId, rangeStart, rangeEnd) {
  return visits
    .filter(visit =>
      visit.eventKind !== 'block' &&
      visit.propertyId === propertyId &&
      visit.startDate &&
      visit.endDate &&
      visit.startDate <= visit.endDate &&
      visit.startDate <= rangeEnd &&
      visit.endDate >= rangeStart
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate))
}

export function getReservationCheckoutDate(reservation) {
  return reservation.lodgifyEndDateExclusive || reservation.endDate || ''
}

export function getReservationNightCount(checkIn, checkOut) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn || '') || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut || '')) return ''
  const start = new Date(`${checkIn}T00:00:00Z`)
  const end = new Date(`${checkOut}T00:00:00Z`)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return ''
  if (start.toISOString().slice(0, 10) !== checkIn || end.toISOString().slice(0, 10) !== checkOut || end < start) return ''
  return Math.round((end - start) / 86400000)
}
