import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js'
import type { SaspayNetwork } from '@/services/payments.service'

/**
 * Pays et moyens de paiement du formulaire de paiement.
 *
 * Tous les paiements en ligne passent par SasPay, et le formulaire ne montre
 * QUE les moyens proposés par l'agrégateur et activés sur le compte
 * (ENABLED_COUNTRIES, CARD_ENABLED). Le réseau et le numéro choisis partent
 * directement chez SasPay : le client valide la demande sur son téléphone.
 */

export type PayKind = 'momo' | 'card' | 'cash'

export interface PayMethod {
  id: string
  label: string
  /** Sous-titre affiché sous le nom (type de paiement). */
  hint: string
  logo?: string
  kind: PayKind
  /** Réseau SasPay correspondant (Mobile Money uniquement). */
  network?: SaspayNetwork
}

const OP = {
  mtn: { id: 'mtn', label: 'MTN MoMo', hint: 'Mobile Money', logo: '/paiement/momo.svg', kind: 'momo', network: 'mtn_bj' },
  moov: { id: 'moov', label: 'Moov Money', hint: 'Mobile Money', logo: '/paiement/moov-africa.svg', kind: 'momo', network: 'moov_bj' },
  celtiis: { id: 'celtiis', label: 'Celtiis Cash', hint: 'Mobile Money', logo: '/paiement/celtiis.svg', kind: 'momo', network: 'celtiis_bj' },
  orange: { id: 'orange', label: 'Orange Money', hint: 'Mobile Money', logo: '/paiement/orange.svg', kind: 'momo' },
  wave: { id: 'wave', label: 'Wave', hint: 'Mobile Money', logo: '/paiement/wave.png', kind: 'momo' },
  mixx: { id: 'mixx', label: 'Mixx by Yas', hint: 'Mobile Money', logo: '/paiement/mixx.svg', kind: 'momo' },
  airtel: { id: 'airtel', label: 'Airtel Money', hint: 'Mobile Money', logo: '/paiement/airtel.svg', kind: 'momo' },
} satisfies Record<string, PayMethod>

export const CARD: PayMethod = { id: 'card', label: 'Carte bancaire', hint: 'Visa · Mastercard', kind: 'card' }
export const CASH: PayMethod = { id: 'cash', label: 'Espèces', hint: 'À la livraison ou en boutique', kind: 'cash' }

/**
 * Ce qui est ACTIVÉ pour LUNARIA : seuls ces pays / moyens apparaissent dans
 * le formulaire. Décision : Bénin uniquement (MTN, Moov, Celtiis), la
 * livraison étant locale. Le serveur n'accepte de toute façon que mtn_bj,
 * moov_bj et celtiis_bj (SaspayInitiateDto).
 */
const ENABLED_COUNTRIES: CountryCode[] = ['BJ']
export const CARD_ENABLED = false

/** Opérateurs Mobile Money par pays — seuls ceux du Bénin sont branchés sur SasPay. */
const MOMO: Partial<Record<CountryCode, PayMethod[]>> = {
  BJ: [OP.mtn, OP.moov, OP.celtiis],
  TG: [{ ...OP.moov, label: 'Moov Money (Flooz)' }, OP.mixx],
  CI: [OP.orange, OP.mtn, OP.moov, OP.wave],
  SN: [OP.orange, OP.wave, OP.mixx],
  BF: [OP.orange, OP.moov],
  NE: [OP.airtel, OP.moov],
}

export const DEFAULT_COUNTRY: CountryCode = 'BJ'

/**
 * Logos des moyens réellement proposés (pastilles du panier, de la page de
 * paiement…) : même source que le formulaire, pour ne jamais afficher un
 * moyen qui n'est pas activé.
 */
export function enabledLogos(): { src: string; alt: string }[] {
  const seen = new Map<string, string>()
  if (CARD_ENABLED) { seen.set('/paiement/visa.svg', 'Visa'); seen.set('/paiement/master.svg', 'Mastercard') }
  for (const c of ENABLED_COUNTRIES) for (const m of MOMO[c] ?? []) if (m.logo && !seen.has(m.logo)) seen.set(m.logo, m.label)
  return [...seen].map(([src, alt]) => ({ src, alt }))
}

/** Moyens proposés pour un pays. Espèces : comptes clients, au Bénin seulement. */
export function methodsFor(country: CountryCode, allowCash: boolean): PayMethod[] {
  const momo = ENABLED_COUNTRIES.includes(country) ? (MOMO[country] ?? []) : []
  const list = [...momo, ...(CARD_ENABLED ? [CARD] : [])]
  if (allowCash && country === 'BJ') list.push(CASH)
  return list
}

export interface PayCountry { code: CountryCode; name: string; dial: string; momo: boolean }

let cache: PayCountry[] | null = null
/**
 * Pays proposés (noms en français, triés) : ceux où le Mobile Money est activé,
 * plus — si la carte est activée — tous les autres pays (paiement par carte).
 */
export function payCountries(): PayCountry[] {
  if (cache) return cache
  const names = new Intl.DisplayNames(['fr'], { type: 'region' })
  cache = getCountries()
    .map((code) => ({ code, name: names.of(code) ?? code, dial: getCountryCallingCode(code), momo: ENABLED_COUNTRIES.includes(code) && !!MOMO[code] }))
    .filter((c) => c.momo || CARD_ENABLED)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  return cache
}

export const flagUrl = (code: string) => `https://flagcdn.com/w40/${code.toLowerCase()}.png`

/** Recherche insensible aux accents et à la casse. */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Numéro saisi → format international (+229…), ou null s'il est invalide.
 * Bénin : depuis 2024 les numéros ont 10 chiffres (préfixe 01) ; un ancien
 * numéro à 8 chiffres est complété automatiquement.
 */
export function toE164(raw: string, country: CountryCode): string | null {
  let digits = raw.replace(/[^\d+]/g, '')
  if (country === 'BJ' && /^\d{8}$/.test(digits)) digits = `01${digits}`
  const p = parsePhoneNumberFromString(digits, country)
  return p?.isValid() ? p.number : null
}

/** Numéro national (sans indicatif) à partir d'un numéro international. */
export function nationalPart(e164: string | undefined, country: CountryCode): string {
  if (!e164) return ''
  const p = parsePhoneNumberFromString(e164, country)
  if (p && p.country === country) return p.nationalNumber
  return ''
}

/**
 * Frais de transaction Mobile Money : À LA CHARGE DU CLIENT (décision de
 * Yanick, 09/07/2026, reconduite avec SasPay le 05/12/2026). SasPay les ajoute
 * au montant débité (« ajoutés »). Taux de NOTRE compte, relevés sur la page
 * Tarification de SasPay le 07/12/2026, identiques pour MTN, Moov et Celtiis
 * Bénin : 3,5 %, frais minimum 7 F. À mettre à jour si SasPay change ses tarifs.
 * `rate: null` = frais annoncés sans être chiffrés.
 */
export const ONLINE_FEE: { rate: number | null; fixed: number; min: number } = { rate: 0.035, fixed: 0, min: 7 }

/** Montant minimum accepté par SasPay pour un paiement Mobile Money. */
export const ONLINE_MIN_AMOUNT = 200

/** Frais estimés pour un montant, ou null si le taux n'est pas renseigné. */
export function onlineFee(amount: number): number | null {
  if (ONLINE_FEE.rate == null) return null
  // Arrondi au centime d'abord : 195000 × 0.035 vaut 6825.000000000001 en
  // flottant, ce qui ferait monter les frais d'un franc avec un simple ceil.
  const raw = Math.round((amount * ONLINE_FEE.rate + ONLINE_FEE.fixed) * 100) / 100
  return Math.max(ONLINE_FEE.min, Math.ceil(raw))
}
