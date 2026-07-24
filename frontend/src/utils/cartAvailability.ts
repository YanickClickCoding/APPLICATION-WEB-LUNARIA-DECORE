import type { CartItem } from '@/types'

/**
 * Un article du panier n'est plus commandable : référence orpheline (produit
 * supprimé, ex. après un re-seed), ou produit/prestation archivé ou marqué
 * indisponible. Même règle que le backend (orders.service priceItems), pour
 * bloquer AVANT le paiement au lieu de découvrir l'erreur en validant.
 */
export function isItemUnavailable(item: CartItem): boolean {
  const p = item.product as (CartItem['product'] & { isArchived?: boolean }) | undefined
  const s = item.service as (CartItem['service'] & { isArchived?: boolean }) | undefined
  if (!p && !s) return true
  if (p) return p.isArchived === true || p.isAvailable === false
  return s!.isArchived === true || s!.isAvailable === false
}
