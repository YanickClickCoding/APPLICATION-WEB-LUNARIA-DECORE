import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Logo from '@/components/ui/Logo'
import Icon from '@/components/ui/Icon'
import { authService } from '@/services/auth.service'
import { useToastStore } from '@/stores/useToastStore'
import { HERO } from '@/utils/images'
import Seo from '@/components/seo/Seo'

const lbl = { fontSize: 13, fontWeight: 700 as const, color: 'var(--ink)', display: 'block', marginBottom: 6 }

/**
 * Réinitialisation du mot de passe SANS email : l'utilisateur prouve son
 * identité avec son email + un code Google Authenticator (comptes ayant activé
 * la 2FA). Étape 1 : vérification → jeton. Étape 2 : nouveau mot de passe.
 * Les comptes sans 2FA doivent passer par l'admin (message d'aide affiché).
 */
export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const toast = useToastStore()

  const [phase, setPhase] = useState<'verify' | 'reset'>('verify')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError('')
    try {
      const { data } = await authService.forgotPasswordVerify(email.trim(), code.trim())
      setResetToken(data.resetToken)
      setPhase('reset')
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message
        ?? 'Vérification impossible. Vérifiez votre email et votre code.')
    } finally { setLoading(false) }
  }

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(newPassword)) {
      setError('Mot de passe : 8 caractères min., avec au moins une lettre et un chiffre.'); return
    }
    setLoading(true); setError('')
    try {
      await authService.resetPassword(resetToken, newPassword)
      toast.success('Mot de passe réinitialisé', 'Connectez-vous avec votre nouveau mot de passe.')
      navigate('/connexion')
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message
        ?? 'Impossible de réinitialiser le mot de passe.')
    } finally { setLoading(false) }
  }

  return (
    <div style={{ minHeight: 'calc(100dvh - 76px)', position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '24px 20px', overflow: 'hidden' }} className="lun-auth">
      <Seo title="Mot de passe oublié" path="/mot-de-passe-oublie" noindex />
      {/* Fond image + voile, cohérent avec la page connexion */}
      <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: 'linear-gradient(165deg, #B0735C 0%, #7c4a3a 55%, #3C1E18 100%)' }}>
        <img src={HERO.valentine} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(165deg, rgba(40,18,14,.45) 0%, rgba(40,18,14,.60) 100%)' }} />
      </div>

      <div className="lun-auth-card" style={{ position: 'relative', width: '100%', maxWidth: 430, background: 'rgba(255,255,255,.38)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,.35)', borderRadius: 'var(--r-lg, 20px)', boxShadow: '0 24px 60px rgba(20,10,16,.45)', padding: '26px 30px' }}>
        <div className="lun-auth-logo" style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
          <Link to="/" aria-label="Retour à l'accueil LUNARIA"><Logo /></Link>
        </div>

        <div className="eyebrow" style={{ color: 'var(--night)' }}>Mot de passe oublié</div>
        <h1 className="display" style={{ fontSize: 30, margin: '6px 0 12px' }}>
          {phase === 'verify' ? 'Récupérer mon compte' : 'Nouveau mot de passe'}
        </h1>

        {phase === 'verify' ? (
          <>
            <p style={{ fontSize: 13.5, color: 'var(--ink)', marginBottom: 16, lineHeight: 1.55 }}>
              Entrez votre email et un code de votre application Google Authenticator
              pour prouver votre identité.
            </p>
            <form onSubmit={handleVerify} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={lbl}>Email</label>
                <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field" placeholder="votre@email.com" />
              </div>
              <div>
                <label style={lbl}>Code d'authentification (6 chiffres)</label>
                <input type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className="field" placeholder="123456" />
              </div>
              {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5 }}>{error}</p>}
              <button type="submit" disabled={loading} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
                {loading ? 'Vérification…' : 'Continuer'}
              </button>
            </form>

            <div style={{ marginTop: 16, padding: '12px 14px', background: 'rgba(255,255,255,.35)', borderRadius: 12, fontSize: 12.5, color: 'var(--ink)', lineHeight: 1.5 }}>
              <strong>Pas de double authentification activée&nbsp;?</strong> La récupération
              automatique n'est possible qu'avec Google Authenticator. Contactez LUNARIA
              sur WhatsApp pour réinitialiser votre mot de passe.
            </div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 13.5, color: 'var(--ink)', marginBottom: 16, lineHeight: 1.55 }}>
              Identité vérifiée. Choisissez votre nouveau mot de passe.
            </p>
            <form onSubmit={handleReset} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={lbl}>Nouveau mot de passe</label>
                <div style={{ position: 'relative' }}>
                  <input type={showPwd ? 'text' : 'password'} autoComplete="new-password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="field" placeholder="••••••••" style={{ paddingRight: 44 }} />
                  <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? 'Masquer' : 'Afficher'} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
                    <Icon name="eye" size={17} color="var(--muted-2)" />
                  </button>
                </div>
              </div>
              {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5 }}>{error}</p>}
              <button type="submit" disabled={loading} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
                {loading ? 'Enregistrement…' : 'Réinitialiser le mot de passe'}
              </button>
            </form>
          </>
        )}

        <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--ink)', fontWeight: 500, marginTop: 18 }}>
          <Link to="/connexion" style={{ color: 'var(--night)', fontWeight: 600 }}>Retour à la connexion</Link>
        </p>
      </div>

      <style>{`.lun-auth .btn-primary{background:var(--night) !important;box-shadow:0 8px 20px rgba(43,20,36,.24) !important;}.lun-auth .btn-primary:hover{filter:brightness(.93);}@media (max-width: 520px) { .lun-auth-card { padding: 22px 18px !important; border-radius: 16px !important; } }`}</style>
    </div>
  )
}
