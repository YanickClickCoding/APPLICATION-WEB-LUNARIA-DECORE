import type { PayKind } from './payCountries'

/**
 * Choix du formulaire de paiement (numéro, Mobile Money ou carte) transmis à
 * la page de paiement pour pré-remplir la fenêtre KKiaPay. Conservé dans
 * sessionStorage (onglet courant) plutôt que dans l'URL : le numéro ne finit
 * ni dans l'historique ni dans les journaux.
 */
export interface PayPref {
  orderId: string
  phone: string // +229…
  country: string // ISO (BJ, TG…)
  kind: PayKind
  label: string // « MTN MoMo », « Carte bancaire »…
}

const KEY = 'lunaria-pay-pref'

export function savePayPref(p: PayPref) {
  try { sessionStorage.setItem(KEY, JSON.stringify(p)) } catch { /* navigation privée */ }
}

/** Préférences de paiement de cette commande, si elles existent. */
export function readPayPref(orderId?: string): PayPref | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as PayPref | null
    return p && orderId && p.orderId === orderId ? p : null
  } catch { return null }
}
