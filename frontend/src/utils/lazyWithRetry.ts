import { lazy } from 'react'

// Type exact de l'argument attendu par React.lazy : () => Promise<{ default: Composant }>.
// On le réutilise pour ne PAS recontraindre les props (AuthPage a une prop
// `initialMode`, etc.) — c'est React.lazy qui infère le bon type de composant.
type LazyFactory = Parameters<typeof lazy>[0]

/**
 * Erreur de « chunk périmé » : survient quand un onglet ouvert sur une ANCIENNE
 * version de l'app demande un fichier JS lazy (hashé) qui a été supprimé par un
 * nouveau déploiement. Le message diffère selon les navigateurs, d'où plusieurs
 * motifs.
 */
export function isStaleChunkError(error: unknown): boolean {
  const msg = `${(error as { message?: string })?.message ?? error ?? ''}`
  return (
    /dynamically imported module/i.test(msg) ||
    /Failed to fetch/i.test(msg) ||
    /Loading chunk .* failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg)
  )
}

/**
 * Garde-fou anti-boucle : on n'autorise UN rechargement automatique que si le
 * précédent date de plus de RELOAD_COOLDOWN_MS. Contrairement à un simple
 * booléen de session (qui, une fois posé, bloquait tout rechargement ultérieur
 * pour le reste de la vie de l'onglet), cette fenêtre glissante permet de se
 * remettre AUTANT DE FOIS que nécessaire — un déploiement par jour, par heure,
 * peu importe — tout en interdisant la boucle infinie « recharge → même erreur
 * → recharge » qui surviendrait en quelques millisecondes.
 */
const RELOAD_KEY = 'lun-stale-reload-at'
const RELOAD_COOLDOWN_MS = 10_000

export function reloadOnceForStaleChunk(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0)
    if (Date.now() - last < RELOAD_COOLDOWN_MS) return false // rechargement trop récent → on laisse remonter l'erreur
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    /* sessionStorage indisponible (mode privé strict) : on recharge quand même */
  }
  // reload(true) est déprécié ; on force le contournement du cache via l'URL.
  window.location.reload()
  return true
}

/**
 * Remplace `lazy(() => import(...))`. Si le premier chargement du chunk échoue
 * pour cause de version périmée, on tente UN rechargement complet de la page
 * (qui va chercher le manifeste à jour et donc les bons noms de chunks). C'est
 * la récupération la plus fiable pour une SPA hébergée derrière un CDN qui purge
 * les anciens fichiers à chaque déploiement (Vercel, Netlify…).
 */
export function lazyWithRetry(factory: LazyFactory) {
  return lazy(async () => {
    try {
      return await factory()
    } catch (error) {
      if (isStaleChunkError(error) && reloadOnceForStaleChunk()) {
        // Le reload est en cours : on renvoie une promesse qui ne résout jamais
        // pour éviter d'afficher un écran d'erreur pendant le rechargement.
        return await new Promise<never>(() => {})
      }
      throw error
    }
  })
}
