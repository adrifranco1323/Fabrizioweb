// Reglas comunes para estados de cuenta (casas y cuentas compartidas).
//
// Un movimiento sin fecha válida (YYYY-MM-DD) no pertenece a ningún periodo: no se
// muestra en el periodo ni suma al saldo inicial. Se devuelve aparte en `undated`
// para que el administrador lo vea y le asigne una fecha.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const hasValidDate = item => typeof item?.date === 'string' && ISO_DATE.test(item.date)

export const sumUSD = items => items.reduce((total, item) => total + (Number(item.amountUSD) || 0), 0)

const byDate = (a, b) => a.date.localeCompare(b.date)

// Separa movimientos en: anteriores al periodo, dentro del periodo y sin fecha.
export function splitByPeriod(items, startDate, endDate) {
  const before = []
  const period = []
  const undated = []
  for (const item of items) {
    if (!hasValidDate(item)) undated.push(item)
    else if (item.date < startDate) before.push(item)
    else if (item.date <= endDate) period.push(item)
  }
  period.sort(byDate)
  return { before, period, undated }
}

// Estado de cuenta de una casa a partir de todos sus ingresos y gastos.
export function computePropertyStatement({ incomes, expenses, startDate, endDate }) {
  const inc = splitByPeriod(incomes, startDate, endDate)
  const exp = splitByPeriod(expenses, startDate, endDate)
  return {
    periodIncomes: inc.period,
    periodExpenses: exp.period,
    undatedIncomes: inc.undated,
    undatedExpenses: exp.undated,
    openingBalanceUSD: sumUSD(inc.before) - sumUSD(exp.before),
  }
}
