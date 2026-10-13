// Fechas SIEMPRE en hora argentina: el grupo juega en Buenos Aires y "hoy",
// "este mes" o "el día del partido" no pueden depender del huso del
// dispositivo ni de UTC (a las 21:01 de un miércoles UTC ya es jueves).

export const TZ = 'America/Argentina/Buenos_Aires'

// YYYY-MM-DD de un instante, en hora argentina (en-CA formatea así)
export function isoDateAR(instant: Date | string = new Date()): string {
  return new Date(instant).toLocaleDateString('en-CA', { timeZone: TZ })
}

export function todayAR(now: Date = new Date()): string {
  return isoDateAR(now)
}

/** la hora (0–23) en Argentina */
export function hourAR(now: Date = new Date()): number {
  return Number(now.toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }))
}

export function monthAR(now: Date = new Date()): string {
  return todayAR(now).slice(0, 7)
}

// Mediodía local de una fecha YYYY-MM-DD: aritmética de días sin saltos de DST
export function atNoon(date: string): Date {
  return new Date(date + 'T12:00:00')
}

export function isoOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function addDays(date: string, days: number): string {
  const d = atNoon(date)
  d.setDate(d.getDate() + days)
  return isoOf(d)
}

export function dayDiff(later: string, earlier: string): number {
  return Math.round((atNoon(later).getTime() - atNoon(earlier).getTime()) / 86_400_000)
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
