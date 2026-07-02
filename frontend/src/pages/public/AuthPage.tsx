import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Logo from '@/components/ui/Logo'
import Icon from '@/components/ui/Icon'
import PhoneInput from '@/components/ui/PhoneInput'
import { useAuthStore } from '@/stores/useAuthStore'
import { authService } from '@/services/auth.service'
import { HERO } from '@/utils/images'

type Mode = 'login' | 'signup'

const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', display: 'block', marginBottom: 6 }

export default function AuthPage({ initialMode = 'login' }: { initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()
  const reduce = useReducedMotion()

  // Login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [twoFactorRequired, setTwoFactorRequired] = useState(false)
  const [twoFactorCode, setTwoFactorCode] = useState('')

  // Signup
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '', confirm: '' })
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))
  // Juste après l'inscription : configuration obligatoire de la double authentification.
  const [signupPhase, setSignupPhase] = useState<'form' | 'setup2fa'>('form')
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')
  const [setupCode, setSetupCode] = useState('')

  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const switchMode = (m: Mode) => {
    setMode(m)
    setError('')
    setShowPwd(false)
    setSignupPhase('form')
    setTwoFactorRequired(false)
    setTwoFactorCode('')
    // garde l'URL cohérente avec le mode affiché, sans recharger la page
    navigate(m === 'login' ? '/connexion' : '/inscription', { replace: true })
  }

  // ── Handler login ─────────────────────────────────────────────
  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError('')
    try {
      const { data } = await authService.login({ email, password, twoFactorCode: twoFactorRequired ? twoFactorCode : undefined })
      if ('requiresTwoFactor' in data) {
        setTwoFactorRequired(true)
        return
      }
      setAuth(data.user, data.tokens.accessToken, data.tokens.refreshToken)
      navigate(data.user.role === 'ADMIN' ? '/admin' : '/')
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? (twoFactorRequired ? 'Code invalide.' : 'Email ou mot de passe incorrect.'))
    } finally { setLoading(false) }
  }

  // ── Handlers signup ─────────────────────────────────────────────
  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (form.password !== form.confirm) { setError('Les mots de passe ne correspondent pas'); return }
    if (form.password.length < 6) { setError('Mot de passe trop court (6 caractères min.)'); return }
    setLoading(true); setError('')
    try {
      const { data } = await authService.register({
        firstName: form.firstName, lastName: form.lastName,
        email: form.email || undefined, phone: form.phone, password: form.password,
      })
      // Connecte immédiatement, puis propose la configuration de la 2FA.
      setAuth(data.user, data.tokens.accessToken, data.tokens.refreshToken)
      const setup = await authService.setupTwoFactor()
      setQrCodeDataUrl(setup.data.qrCodeDataUrl)
      setSignupPhase('setup2fa')
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Erreur lors de l\'inscription')
    } finally { setLoading(false) }
  }

  const handleConfirmSetup = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError('')
    try {
      await authService.confirmTwoFactor(setupCode)
      navigate('/')
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Code invalide.')
    } finally { setLoading(false) }
  }

  const isLogin = mode === 'login'
  const panel = isLogin
    ? { img: HERO.valentine, title: <>Bon retour parmi<br />nous.</>, desc: 'Retrouvez vos commandes, vos événements et discutez avec notre équipe.' }
    : { img: HERO.wedding, title: <>Créons ensemble<br />vos plus beaux moments.</>, desc: 'Rejoignez LUNARIA et bénéficiez de -10% sur votre première commande.' }

  const anim = reduce
    ? {}
    : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.22, ease: 'easeOut' as const } }

  return (
    <div style={{ height: 'calc(100dvh - 76px)', display: 'flex', overflow: 'hidden' }} className="lun-auth">
      {/* Visuel gauche — crossfade selon le mode */}
      <div className="lun-auth-visual" style={{ flex: 1, position: 'relative', overflow: 'hidden', background: 'linear-gradient(165deg, #B0735C 0%, #7c4a3a 55%, #3C1E18 100%)' }}>
        <AnimatePresence mode="wait">
          <motion.img
            key={panel.img}
            src={panel.img} alt=""
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .55 }}
            initial={reduce ? undefined : { opacity: 0 }}
            animate={reduce ? undefined : { opacity: .55 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.4 }}
          />
        </AnimatePresence>
        {/* Trame diagonale fine — texture premium par-dessus la photo */}
        <div aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: 'repeating-linear-gradient(135deg, rgba(255,255,255,.05) 0 2px, transparent 2px 26px)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', inset: 0, padding: 56, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: 'linear-gradient(165deg, rgba(60,30,24,.20) 0%, rgba(60,30,24,.05) 35%, rgba(50,24,20,.72) 100%)' }}>
          <Link to="/" aria-label="Retour à l'accueil LUNARIA" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 10 }}>
          </Link>
          <AnimatePresence mode="wait">
            <motion.div key={mode} {...anim}>
              <h2 className="display" style={{ fontSize: 44, color: '#fff', lineHeight: 1.05 }}>{panel.title}</h2>
              <p style={{ color: 'rgba(255,255,255,.7)', marginTop: 14, maxWidth: 360 }}>{panel.desc}</p>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Formulaire */}
      <div style={{ flex: 1, height: '100%', overflowY: 'auto', display: 'flex', justifyContent: 'center', padding: '24px 32px', background: 'var(--ivory)' }}>
        <div style={{ width: '100%', maxWidth: isLogin ? 400 : 420, margin: 'auto 0' }}>
          <div className="lun-auth-logo" style={{ display: 'none', justifyContent: 'center', marginBottom: 24 }}><Link to="/" aria-label="Retour à l'accueil LUNARIA"><Logo /></Link></div>

          {signupPhase !== 'setup2fa' && (
            /* Bascule Connexion / Inscription */
            <div role="tablist" aria-label="Connexion ou inscription"
              style={{ display: 'flex', background: 'var(--ivory-2)', borderRadius: 'var(--r-pill)', padding: 4, marginBottom: 18 }}>
              {(['login', 'signup'] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)}
                  style={{ flex: 1, padding: '11px', borderRadius: 'var(--r-pill)', border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600,
                    background: mode === m ? 'var(--paper)' : 'transparent', color: mode === m ? 'var(--ink)' : 'var(--muted)', boxShadow: mode === m ? 'var(--sh-sm)' : 'none', transition: 'background .18s, color .18s' }}>
                  {m === 'login' ? 'Se connecter' : "S'inscrire"}
                </button>
              ))}
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div key={mode} {...anim}>
              {isLogin ? (
                <>
                  <div className="eyebrow" style={{ color: 'var(--night)' }}>Connexion</div>
                  <h1 className="display" style={{ fontSize: 34, margin: '6px 0 18px' }}>Bon retour</h1>

                  <form onSubmit={handlePassword} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {twoFactorRequired ? (
                      <div>
                        <label style={lbl}>Code de l'application d'authentification</label>
                        <input type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6}
                          value={twoFactorCode} onChange={(e) => setTwoFactorCode(e.target.value)} className="field" placeholder="123456" autoFocus />
                        <button type="button" onClick={() => { setTwoFactorRequired(false); setTwoFactorCode(''); setError('') }}
                          style={{ fontSize: 12, color: 'var(--coral)', background: 'none', border: 'none', cursor: 'pointer', marginTop: 8 }}>Retour</button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label style={lbl}>Email</label>
                          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field" placeholder="votre@email.com" />
                        </div>
                        <div>
                          <label style={lbl}>Mot de passe</label>
                          <div style={{ position: 'relative' }}>
                            <input type={showPwd ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="field" placeholder="••••••••" style={{ paddingRight: 44 }} />
                            <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
                              <Icon name="eye" size={17} color="var(--muted-2)" />
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                    {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5 }}>{error}</p>}
                    <button type="submit" disabled={loading} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
                      {loading ? 'Connexion…' : twoFactorRequired ? 'Vérifier le code' : 'Se connecter'}
                    </button>
                  </form>

                  <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)', marginTop: 24 }}>
                    Pas encore de compte ?{' '}
                    <button type="button" onClick={() => switchMode('signup')} style={{ color: 'var(--night)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}>S'inscrire</button>
                  </p>
                </>
              ) : signupPhase === 'setup2fa' ? (
                <>
                  <div className="eyebrow" style={{ color: 'var(--night)' }}>Dernière étape</div>
                  <h1 className="display" style={{ fontSize: 34, margin: '6px 0 8px' }}>Sécurisez votre compte</h1>
                  <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 18 }}>
                    Scannez ce QR code avec Google Authenticator (ou une app compatible), puis entrez le code à 6 chiffres généré pour activer la double authentification.
                  </p>
                  {qrCodeDataUrl && <img src={qrCodeDataUrl} alt="QR code de configuration" style={{ width: 180, height: 180, marginBottom: 18 }} />}

                  <form onSubmit={handleConfirmSetup} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div>
                      <label style={lbl}>Code à 6 chiffres</label>
                      <input type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6}
                        value={setupCode} onChange={(e) => setSetupCode(e.target.value)} className="field" placeholder="123456" />
                    </div>
                    {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5 }}>{error}</p>}
                    <button type="submit" disabled={loading} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
                      {loading ? 'Vérification…' : 'Activer et continuer'}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <div className="eyebrow" style={{ color: 'var(--night)' }}>Inscription</div>
                  <h1 className="display" style={{ fontSize: 34, margin: '6px 0 16px' }}>Créer mon compte</h1>

                  <form onSubmit={handleSignup} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      <div><label style={lbl}>Prénom</label><input autoComplete="given-name" required value={form.firstName} onChange={(e) => set('firstName', e.target.value)} className="field" placeholder="Rosine" /></div>
                      <div><label style={lbl}>Nom</label><input autoComplete="family-name" required value={form.lastName} onChange={(e) => set('lastName', e.target.value)} className="field" placeholder="Akpovi" /></div>
                    </div>
                    <div><label style={lbl}>Téléphone (MTN/Moov)</label><PhoneInput value={form.phone} onChange={(v) => set('phone', v)} required /></div>
                    <div><label style={lbl}>Email (optionnel)</label><input type="email" autoComplete="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="field" placeholder="votre@email.com" /></div>
                    <div>
                      <label style={lbl}>Mot de passe</label>
                      <div style={{ position: 'relative' }}>
                        <input type={showPwd ? 'text' : 'password'} autoComplete="new-password" required minLength={6} value={form.password} onChange={(e) => set('password', e.target.value)} className="field" placeholder="••••••••" style={{ paddingRight: 44 }} />
                        <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
                          <Icon name="eye" size={17} color="var(--muted-2)" />
                        </button>
                      </div>
                    </div>
                    <div><label style={lbl}>Confirmer le mot de passe</label><input type={showPwd ? 'text' : 'password'} autoComplete="new-password" required value={form.confirm} onChange={(e) => set('confirm', e.target.value)} className="field" placeholder="••••••••" /></div>
                    {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5 }}>{error}</p>}
                    <button type="submit" disabled={loading} className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 4 }}>
                      {loading ? 'Création…' : 'Créer mon compte'}
                    </button>
                  </form>

                  <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--muted)', marginTop: 16 }}>
                    Déjà un compte ?{' '}
                    <button type="button" onClick={() => switchMode('login')} style={{ color: 'var(--night)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}>Se connecter</button>
                  </p>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <style>{`.lun-auth .btn-primary{background:var(--night) !important;box-shadow:0 8px 20px rgba(43,20,36,.24) !important;}.lun-auth .btn-primary:hover{filter:brightness(.93);}@media (max-width: 860px) { .lun-auth-visual { display: none !important; } .lun-auth-logo { display: flex !important; } }`}</style>
    </div>
  )
}
