import type { PayKind } from './payCountries'
import type { SaspayNetwork } from '@/services/payments.service'

/**
 * Choix du formulaire de paiement (opérateur et numéro) transmis à la page de
 * paiement, qui envoie aussitôt la demande sur le téléphone. Conservé dans
 * sessionStorage (onglet courant) plutôt que dans l'URL : le numéro ne finit
 * ni dans l'historique ni dans les journaux.
 */
export interface PayPref {
  orderId: string
  phone: string // +229…
  country: string // ISO (BJ, TG…)
  kind: PayKind
  network?: SaspayNetwork // réseau SasPay (mtn_bj…)
  label: string // « MTN MoMo », « Moov Money »…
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
