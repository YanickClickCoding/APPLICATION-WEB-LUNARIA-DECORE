import { useState } from 'react'
import Icon from '@/components/ui/Icon'
import GoogleButton from '@/components/auth/GoogleButton'
import { authService } from '@/services/auth.service'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'

/**
 * Invitation à finaliser un compte INVITÉ (commande passée sans inscription) :
 * l'email + un mot de passe transforment le compte en compte complet, qui garde
 * ses commandes et permet de se reconnecter depuis n'importe quel appareil.
 * Ne s'affiche que pour un invité ; disparaît une fois le compte finalisé.
 */
export default function GuestAccountCard({ compact = false, style }: { compact?: boolean; style?: React.CSSProperties }) {
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const toast = useToastStore()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  if (!user?.isGuest) return null

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const { data } = await authService.completeGuest({ email: email.trim(), password })
      setUser(data.user)
      toast.success('Compte finalisé', 'Vous pouvez désormais vous connecter avec votre email.')
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
      setError((Array.isArray(msg) ? msg[0] : msg) || 'Impossible de finaliser le compte.')
    } finally {
      setLoading(false)
    }
  }

  const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }

  return (
    <div className="card" style={{ padding: compact ? 20 : 26, border: '1px solid var(--line-2)', textAlign: 'left', ...style }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 16 }}>
        <span style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--coral-soft)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="user" size={18} color="var(--coral-deep)" />
        </span>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15.5 }}>Finalisez votre compte</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.5, marginTop: 2 }}>
            Continuez avec Google, ou ajoutez un email et un mot de passe, pour retrouver vos commandes depuis n'importe quel appareil.
            Sans cela, elles ne restent accessibles que sur ce téléphone ou cet ordinateur.
          </div>
        </div>
      </div>
      {/* Un clic : le compte devient un compte Google, commandes conservées. */}
      <GoogleButton mode="link" separator="below"
        onDone={() => toast.success('Compte finalisé', 'Vous pourrez vous reconnecter avec Google.')} />
      <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
        <div>
          <label style={lbl} htmlFor="guest-email">Email</label>
          <input id="guest-email" type="email" className="field" autoComplete="email" required
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="votre@email.com" />
        </div>
        <div>
          <label style={lbl} htmlFor="guest-pwd">Mot de passe</label>
          <div style={{ position: 'relative' }}>
            <input id="guest-pwd" type={showPwd ? 'text' : 'password'} className="field" autoComplete="new-password" required minLength={8}
              value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8 caractères, une lettre et un chiffre" style={{ paddingRight: 44 }} />
            <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
              <Icon name="eye" size={17} color="var(--muted-2)" />
            </button>
          </div>
        </div>
        {error && <p role="alert" style={{ margin: 0, color: 'var(--coral-deep)', fontSize: 13 }}>{error}</p>}
        <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: '100%' }}>
          {loading ? 'Enregistrement…' : 'Créer mon compte'}
        </button>
      </form>
    </div>
  )
}
