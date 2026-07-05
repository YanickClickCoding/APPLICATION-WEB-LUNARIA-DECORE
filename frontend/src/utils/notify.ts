// Notifications de messagerie : son + notification système (navigateur/OS).
// Utilisé par ChatListener à chaque nouveau message entrant.

/**
 * Joue un petit « bip » de notification. Généré via l'API Web Audio (aucun
 * fichier son à embarquer). Silencieux si le navigateur bloque l'audio tant
 * que l'utilisateur n'a pas interagi avec la page (comportement normal).
 */
export function playNotificationSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    // Deux notes courtes façon « ding-dong » discret.
    const notes = [
      { f: 880, t: 0 },
      { f: 1174, t: 0.12 },
    ]
    notes.forEach(({ f, t }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      gain.gain.setValueAtTime(0.0001, now + t)
      gain.gain.exponentialRampToValueAtTime(0.25, now + t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.18)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + t)
      osc.stop(now + t + 0.2)
    })
    // Libère le contexte audio après la lecture.
    setTimeout(() => ctx.close().catch(() => {}), 600)
  } catch {
    /* audio non disponible → on ignore silencieusement */
  }
}

/**
 * Demande (si nécessaire) la permission d'afficher des notifications système.
 * À appeler après une interaction utilisateur pour éviter le blocage navigateur.
 */
export function ensureNotificationPermission() {
  if (!('Notification' in window)) return
  if (Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {})
  }
}

/**
 * Affiche une notification système (comme WhatsApp) — visible même si l'onglet
 * est en arrière-plan. N'affiche rien si l'onglet est déjà au premier plan
 * (l'utilisateur voit déjà le message) ou si la permission n'est pas accordée.
 */
export function showSystemNotification(title: string, body: string, onClick?: () => void) {
  try {
    if (!('Notification' in window)) return
    if (Notification.permission !== 'granted') return
    // Onglet actif et visible → pas de notif système (le toast suffit).
    if (document.visibilityState === 'visible') return
    const n = new Notification(title, {
      body,
      icon: '/favicon-32.png',
      badge: '/favicon-32.png',
      tag: 'lunaria-message', // regroupe les notifs successives
    })
    if (onClick) {
      n.onclick = () => {
        window.focus()
        onClick()
        n.close()
      }
    }
  } catch {
    /* notifications non disponibles → on ignore */
  }
}
