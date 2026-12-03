import { describe, expect, it } from 'vitest'
import { findByName, nameKey, sameName } from './names'
import type { Player } from './types'

const mk = (id: string, name: string, active = true): Player => ({
  id,
  name,
  active,
  createdAt: '2026-01-01T00:00:00Z',
})

describe('nameKey', () => {
  it('ignora tildes, mayúsculas y espacios en las puntas', () => {
    expect(nameKey('  Martín ')).toBe('martin')
    expect(nameKey('MARTIN')).toBe('martin')
    expect(nameKey('Ñandú')).toBe('nandu')
    expect(sameName('Eze J', 'eze j')).toBe(true)
    expect(sameName('Martín', 'Martina')).toBe(false)
  })

  it('nombres compuestos y todas las tildes (DataContext.addPlayer usa esta misma función)', () => {
    expect(nameKey(' El Sebolla ')).toBe('el sebolla')
    expect(nameKey('ÁÉÍÓÚ ü ñ')).toBe('aeiou u n')
    expect(sameName('José María', 'jose maria')).toBe(true)
  })
})

describe('findByName', () => {
  const players = [mk('a', 'Martín'), mk('b', 'Colo', false)]

  it('encuentra al homónimo, activo o inactivo', () => {
    expect(findByName(players, 'martin')?.id).toBe('a')
    expect(findByName(players, ' COLO')?.id).toBe('b')
    expect(findByName(players, 'Fran')).toBeUndefined()
  })

  it('al renombrar no se encuentra a sí mismo', () => {
    expect(findByName(players, 'Martin', 'a')).toBeUndefined()
    expect(findByName(players, 'Colo', 'a')?.id).toBe('b')
  })

  it('un nombre vacío no es de nadie', () => {
    expect(findByName([mk('x', '')], '   ')).toBeUndefined()
  })
})
