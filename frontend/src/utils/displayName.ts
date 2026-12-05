type Person = { firstName?: string; lastName?: string; phone?: string } | null | undefined

/**
 * Nom court « Awa D. ». Sans nom de famille (client invité, compte Google
 * incomplet) : le prénom seul, sans point orphelin (« Client . »).
 */
export function shortName(p: Person): string {
  if (!p) return '—'
  const first = p.firstName?.trim() ?? ''
  const last = p.lastName?.trim() ?? ''
  if (last) return `${first} ${last[0]}.`.trim()
  return first || '—'
}

/**
 * Variante pour l'admin : un invité qui n'a donné que son numéro apparaît
 * sous ce numéro (plus parlant qu'une liste de « Client »).
 */
export function adminName(p: Person): string {
  if (!p) return '—'
  const first = p.firstName?.trim() ?? ''
  if (!p.lastName?.trim() && (!first || first === 'Client') && p.phone) return p.phone
  return shortName(p)
}
