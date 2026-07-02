/**
 * Génère une liste condensée de numéros de page avec ellipses ('…'),
 * pour éviter d'afficher 17+ boutons sur une seule ligne (illisible sur mobile).
 * Ex: page 7 sur 17 → [1, '…', 6, 7, 8, '…', 17]
 */
export function paginationRange(current: number, total: number, siblings = 1): (number | '…')[] {
  const totalNumbers = siblings * 2 + 5 // premier, dernier, page courante, 2 ellipses, voisins
  if (total <= totalNumbers) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }

  const leftSibling = Math.max(current - siblings, 1)
  const rightSibling = Math.min(current + siblings, total)
  const showLeftEllipsis = leftSibling > 2
  const showRightEllipsis = rightSibling < total - 1

  if (!showLeftEllipsis && showRightEllipsis) {
    const leftRange = Array.from({ length: 3 + siblings * 2 }, (_, i) => i + 1)
    return [...leftRange, '…', total]
  }

  if (showLeftEllipsis && !showRightEllipsis) {
    const rightRange = Array.from({ length: 3 + siblings * 2 }, (_, i) => total - (3 + siblings * 2) + i + 1)
    return [1, '…', ...rightRange]
  }

  const middleRange = Array.from({ length: rightSibling - leftSibling + 1 }, (_, i) => leftSibling + i)
  return [1, '…', ...middleRange, '…', total]
}
