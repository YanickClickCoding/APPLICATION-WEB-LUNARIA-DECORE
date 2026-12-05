import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import { useAuthStore } from '@/stores/useAuthStore'

/**
 * Bannière de rappel : incite les clients qui n'ont PAS activé la double
 * authentification à le faire. Persistante — elle réapparaît à chaque session
 * tant que la 2FA n'est pas activée (seul moyen de récupérer son mot de passe
 * en cas d'oubli, puisqu'il n'y a pas de reset par email).
 *
 * On autorise juste un masquage temporaire pour la session courante (croix),
 * mais elle revient à la prochaine connexion : le rappel reste tant que la 2FA
 * n'est pas activée.
 */
export default function TwoFactorReminder() {
  const { user, isAuthenticated } = useAuthStore()
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState(false)

  // Uniquement pour un client connecté sans 2FA. Jamais pour l'admin, ni pour
  // un invité (pas de mot de passe : il doit d'abord finaliser son compte).
  const show =
    isAuthenticated &&
    !!user &&
    user.role !== 'ADMIN' &&
    !user.isGuest &&
    !user.twoFactorEnabled &&
    !dismissed

  if (!show) return null

  return (
    <div
      role="status"
      style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 40,
        background: 'var(--night, #2b1424)', color: '#fff',
        padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12,
        justifyContent: 'center', flexWrap: 'wrap',
        boxShadow: '0 -6px 24px rgba(0,0,0,.25)',
      }}
    >
      <Icon name="shield" size={18} color="var(--gold-bright, #efc45a)" />
      <span style={{ fontSize: 13.5, lineHeight: 1.4, maxWidth: 620 }}>
        <strong>Sécurisez votre compte.</strong> Activez la double authentification
        (Google Authenticator) — c'est aussi le seul moyen de récupérer votre compte
        si vous oubliez votre mot de passe.
      </span>
      <button
        onClick={() => navigate('/compte/parametres')}
        style={{ background: 'var(--gold-bright, #efc45a)', color: 'var(--night, #2b1424)', border: 'none', borderRadius: 999, padding: '8px 16px', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}
      >
        Activer maintenant
      </button>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Masquer pour cette session"
        style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,.7)', cursor: 'pointer', display: 'flex', padding: 4 }}
      >
        <Icon name="close" size={16} color="rgba(255,255,255,.7)" />
      </button>
    </div>
  )
}
