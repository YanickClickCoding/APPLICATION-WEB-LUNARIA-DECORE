import { useEffect, useMemo, useState } from 'react'

/**
 * Pagination CÔTÉ CLIENT pour les listes déjà entièrement chargées en mémoire
 * (catégories, fournisseurs, avis…). Découpe `items` en pages de `pageSize`.
 *
 * Reprend automatiquement à la page 1 quand la liste change de taille (ex.
 * après une recherche qui filtre les résultats) — sinon on pourrait rester
 * bloqué sur une page 5 devenue vide.
 */
export function useClientPaging<T>(items: T[], pageSize = 10) {
  const [page, setPage] = useState(1)
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))

  // Recale la page si elle dépasse le nouveau nombre de pages.
  useEffect(() => {
    if (page > totalPages) setPage(1)
  }, [page, totalPages])

  const pageItems = useMemo(
    () => items.slice((page - 1) * pageSize, page * pageSize),
    [items, page, pageSize],
  )

  return { page, setPage, totalPages, pageItems, total: items.length, pageSize }
}
