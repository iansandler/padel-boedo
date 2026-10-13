import { atNoon, dayDiff } from './dates'

// Formatos argentinos: $12.000, 8,3, "jue 15 oct".

export function money(n: number): string {
  const v = Object.is(n, -0) ? 0 : Math.round(n)
  const abs = Math.abs(v).toLocaleString('es-AR')
  return v < 0 ? `−$${abs}` : `$${abs}`
}

export function decimal(n: number, digits = 1): string {
  return n.toLocaleString('es-AR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const DOW_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const MON_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "jue 15 oct" */
export function fmtDay(date: string): string {
  const d = atNoon(date)
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`
}

/** "Jueves 15" */
export function fmtDayName(date: string): string {
  const d = atNoon(date)
  return `${cap(DOW_LONG[d.getDay()])} ${d.getDate()}`
}

/** "Jueves" */
export function fmtWeekday(date: string): string {
  return cap(DOW_LONG[atNoon(date).getDay()])
}

/** "Jueves 15/10" */
export function fmtDayShort(date: string): string {
  const d = atNoon(date)
  return `${cap(DOW_LONG[d.getDay()])} ${d.getDate()}/${d.getMonth() + 1}`
}

/** "15/10" */
export function fmtShort(date: string): string {
  const d = atNoon(date)
  return `${d.getDate()}/${d.getMonth() + 1}`
}

/** "Hoy" · "Mañana" · "Ayer" · "Jueves 15" */
export function relativeDay(date: string, today: string): string {
  const diff = dayDiff(date, today)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Mañana'
  if (diff === -1) return 'Ayer'
  return fmtDayName(date)
}

/** "en 3 días" / "" */
export function inDays(date: string, today: string): string {
  const diff = dayDiff(date, today)
  if (diff <= 1) return ''
  return `en ${diff} días`
}

/** "Octubre 2026" */
export function fmtMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${cap(MON_LONG[m - 1])} ${y}`
}

/** "octubre" */
export function monthName(month: string): string {
  return MON_LONG[Number(month.split('-')[1]) - 1]
}

/** "Pela, Edu y Sebi" · "Pela e Ian": la "y" pasa a "e" antes del sonido /i/
 *  (toda "i" inicial; "hi" + vocal es diptongo y queda "y": "y Hiedra") */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  const last = names[names.length - 1]
  const soundsI = /^[ií]/i.test(last) || (/^h[ií]/i.test(last) && !/^hi[aeouáéó]/i.test(last))
  return `${names.slice(0, -1).join(', ')} ${soundsI ? 'e' : 'y'} ${last}`
}
