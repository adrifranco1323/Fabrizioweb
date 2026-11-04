function unfoldLines(icalText) {
  return icalText
    .replace(/\r\n[ \t]/g, '')
    .replace(/\n[ \t]/g, '')
    .split(/\r?\n/)
}

function parseDateValue(value) {
  const date = value.trim().slice(0, 8)
  if (!/^\d{8}$/.test(date)) return ''
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`
}

function subtractOneDay(isoDate) {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

export function parseIcalEvents(icalText) {
  const events = []
  let current = null

  unfoldLines(icalText).forEach(line => {
    if (line === 'BEGIN:VEVENT') {
      current = {}
      return
    }
    if (line === 'END:VEVENT') {
      if (current?.uid && current.startDate && current.endDateExclusive) {
        events.push({
          uid: current.uid,
          summary: current.summary || 'Reserva Lodgify',
          startDate: current.startDate,
          endDate: subtractOneDay(current.endDateExclusive),
          endDateExclusive: current.endDateExclusive,
        })
      }
      current = null
      return
    }
    if (!current) return

    const separator = line.indexOf(':')
    if (separator === -1) return
    const name = line.slice(0, separator).split(';')[0]
    const value = line.slice(separator + 1)
    if (name === 'UID') current.uid = value
    if (name === 'SUMMARY') current.summary = value
    if (name === 'DTSTART') current.startDate = parseDateValue(value)
    if (name === 'DTEND') current.endDateExclusive = parseDateValue(value)
  })

  return events
}
