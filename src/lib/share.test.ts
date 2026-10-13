import { describe, expect, it } from 'vitest'
import { dropMessage, movedMessage, nightMessage, recoveryMessage, resultMessage, suspendMessage, type NightShare } from './share'

const base = 'https://padel-boedo.vercel.app'
const night = (over: Partial<NightShare>): NightShare => ({
  day: '2026-10-15',
  slotDate: '2026-10-15',
  phase: 'abierta',
  openingMonday: false,
  opensOn: '2026-10-12',
  cupos: 4,
  cupo: [],
  espera: [],
  base,
  ...over,
})

describe('mensajes para el grupo', () => {
  it('el lunes: abrió la lista y el lunes tiene prioridad', () => {
    expect(nightMessage(night({ openingMonday: true, cupo: ['Ian', 'Fran'] }))).toBe(
      [
        '🎾 Jueves 15/10 · abrió la lista',
        'Anotate hoy: el lunes tiene prioridad.',
        'Anotados: Ian y Fran (2 de 4)',
        `${base}/fecha/2026-10-15`,
      ].join('\n'),
    )
  })

  it('la lista con espera en orden, y cuántos faltan', () => {
    expect(nightMessage(night({ cupo: ['Ian', 'Fran', 'Tomi', 'Lucas'], espera: ['Colo', 'Nico'] }))).toBe(
      ['🎾 Jueves 15/10', 'Juegan: Ian, Fran, Tomi y Lucas', 'Espera: 1º Colo · 2º Nico', `${base}/fecha/2026-10-15`].join('\n'),
    )
    expect(nightMessage(night({ cupo: ['Ian', 'Fran', 'Tomi'] }))).toContain('Falta 1: anotate acá')
  })

  it('antes de que abra, hoy con parejas y ¿cómo salió?', () => {
    expect(nightMessage(night({ phase: 'proxima' }))).toContain('la lista abre el lunes 12/10')
    expect(
      nightMessage(night({ phase: 'hoy', cupo: ['A', 'B', 'C', 'D'], pairs: [['A', 'B'], ['C', 'D']] })),
    ).toContain('A y B vs C y D')
    expect(nightMessage(night({ phase: 'por_cargar', cupo: ['A', 'B', 'C', 'D'] }))).toContain(
      `Cargá el resultado: ${base}/fecha/2026-10-15`,
    )
  })

  it('el resultado se cuenta desde el ganador', () => {
    const msg = resultMessage({
      day: '2026-10-15',
      slotDate: '2026-10-15',
      teamA: ['Ian', 'Fran'],
      teamB: ['Tomi', 'Lucas'],
      sets: [
        { a: 3, b: 6 },
        { a: 2, b: 6 },
      ],
      base,
    })
    expect(msg).toBe(
      ['🎾 Jueves 15/10', 'Ganaron Tomi y Lucas 6-3 6-2', 'contra Ian y Fran', `Votá la figura: ${base}/fecha/2026-10-15`].join('\n'),
    )
  })

  it('empate 1-1', () => {
    const msg = resultMessage({
      day: '2026-10-15',
      slotDate: '2026-10-15',
      teamA: ['A', 'B'],
      teamB: ['C', 'D'],
      sets: [
        { a: 6, b: 3 },
        { a: 3, b: 6 },
      ],
      base,
    })
    expect(msg).toContain('Empataron A y B con C y D: 6-3 3-6')
  })

  it('me bajo: quién entra, cedí, o queda un lugar', () => {
    const common = { day: '2026-10-15', slotDate: '2026-10-15', juegan: ['A', 'B', 'C', 'Colo'], base }
    expect(dropMessage({ ...common, sameDay: false, ceded: false, entra: 'Colo' })).toBe(
      ['Me bajo del jueves 15/10. Entra Colo.', 'Juegan: A, B, C y Colo', `${base}/fecha/2026-10-15`].join('\n'),
    )
    expect(dropMessage({ ...common, sameDay: true, ceded: false, entra: 'Colo' })).toContain('Hoy no llego. Entra Colo.')
    expect(dropMessage({ ...common, sameDay: false, ceded: true, entra: 'Colo' })).toContain(
      'Le dejo mi lugar del jueves 15/10 a Colo.',
    )
    expect(dropMessage({ ...common, sameDay: false, ceded: false })).toBe(
      ['Me bajo del jueves 15/10: queda 1 lugar.', `¿Alguien? Anotate acá: ${base}/fecha/2026-10-15`].join('\n'),
    )
    expect(dropMessage({ ...common, sameDay: false, ceded: false, free: 2 })).toContain('quedan 2 lugares')
    const lunes = dropMessage({ ...common, sameDay: false, ceded: false, entra: 'Colo', provisional: true })
    expect(lunes).toContain('Me bajo del jueves 15/10. Por ahora entra Colo.')
    expect(lunes).toContain('Hasta la medianoche la lista puede cambiar.')
  })

  it('no se juega, otro día y partido extra', () => {
    expect(suspendMessage({ day: '2026-10-15', aFavor: true, amount: 72000, nextMonth: 'noviembre' })).toBe(
      'Jueves 15/10: no se juega.\nEl turno queda a favor: $72.000 menos en noviembre.',
    )
    expect(suspendMessage({ day: '2026-10-15', aFavor: false, amount: 0, nextMonth: 'noviembre' })).toContain(
      'El turno se pierde.',
    )
    expect(movedMessage({ from: '2026-10-15', to: '2026-10-16', slotDate: '2026-10-15', names: ['A', 'B'], base })).toContain(
      'El jueves 15/10 pasa al viernes 16/10.',
    )
    expect(recoveryMessage({ date: '2026-10-24', sourceDay: '2026-10-08', base })).toContain(
      'Partido extra el sábado 24/10, con el turno a favor del 8/10',
    )
  })
})
