import type { Player } from './types'

// Nombres de jugadores: "Martín", "martin" y " MARTIN " son la misma persona.
// Es la misma regla con la que DataContext.addPlayer reusa (y reactiva) a
// alguien en vez de duplicarlo: toda pantalla que avise "ese nombre ya está"
// tiene que usar esta, o promete algo distinto de lo que después pasa.

/** el nombre sin tildes, sin mayúsculas y sin espacios en las puntas */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b)
}

/** el jugador que ya tiene ese nombre (activo o no); `exceptId` = el que se está renombrando */
export function findByName(players: Player[], name: string, exceptId?: string): Player | undefined {
  const key = nameKey(name)
  if (!key) return undefined
  return players.find((p) => p.id !== exceptId && nameKey(p.name) === key)
}
