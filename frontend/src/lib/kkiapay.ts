/**
 * Chargeur du widget KKiaPay (https://cdn.kkiapay.me/k.js).
 * Le SDK s'attache à `window` (openKkiapayWidget, addSuccessListener, …).
 * On charge le script une seule fois et on type les fonctions globales utiles.
 */

export interface KkiapayWidgetOptions {
  amount: number
  key: string
  sandbox?: boolean
  position?: 'left' | 'right' | 'center'
  theme?: string
  phone?: string
  name?: string
  email?: string
  paymentmethod?: 'momo' | 'card' | 'wallet'
  /** Données libres renvoyées dans le callback (on y met notre paymentId). */
  data?: string
}

export interface KkiapaySuccessResponse {
  transactionId: string
  data?: string
}

declare global {
  interface Window {
    openKkiapayWidget?: (opts: KkiapayWidgetOptions) => void
    addSuccessListener?: (cb: (res: KkiapaySuccessResponse) => void) => void
    addFailedListener?: (cb: (res: unknown) => void) => void
    removeKkiapayListener?: (event: string, cb: (...args: unknown[]) => void) => void
  }
}

const SCRIPT_SRC = 'https://cdn.kkiapay.me/k.js'
let loadingPromise: Promise<void> | null = null

/** Charge le script KKiaPay (idempotent) et résout quand le widget est prêt. */
export function loadKkiapay(): Promise<void> {
  if (typeof window !== 'undefined' && window.openKkiapayWidget) {
    return Promise.resolve()
  }
  if (loadingPromise) return loadingPromise

  loadingPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${SCRIPT_SRC}"]`,
    )
    if (existing) {
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () =>
        reject(new Error('Échec de chargement du widget KKiaPay')),
      )
      // Si déjà chargé entre-temps
      if (window.openKkiapayWidget) resolve()
      return
    }
    const script = document.createElement('script')
    script.src = SCRIPT_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () =>
      reject(new Error('Échec de chargement du widget KKiaPay'))
    document.body.appendChild(script)
  })
  return loadingPromise
}
