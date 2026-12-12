import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import Logo from '@/components/ui/Logo'
import Icon from '@/components/ui/Icon'
import PhoneInput from '@/components/ui/PhoneInput'
import GoogleButton from '@/components/auth/GoogleButton'
import { useAuthStore } from '@/stores/useAuthStore'
import { authService } from '@/services/auth.service'
import { HERO } from '@/utils/images'

type Mode = 'login' | 'signup'

const lbl = { fontSize: 13, fontWeight: 700 as const, color: 'var(--ink)', display: 'block', marginBottom: 6 }

export default function AuthPage({ initialMode = 'login' }: { initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode)
  const { setAuth } = useAuthStore()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const reduce = useReducedMotion()

  /**
   * Où renvoyer l'utilisateur après connexion/inscription.
   * L'admin va toujours à son espace. Un client est ramené à la destination
   * qu'il visait avant d'être invité à se connecter (?next=), sinon l'accueil.
   * On n'accepte qu'un chemin interne (commence par "/") pour éviter les
   * redirections ouvertes vers un site externe.
   */
  const destinationFor = (role?: string) => {
    if (role === 'ADMIN') return '/admin'
    const next = searchParams.get('next')
    if (next && next.startsWith('/') && !next.startsWith('//')) return next
    return '/'
  }

  // Login
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [twoFactorRequired, setTwoFactorRequired] = useState(false)
  const [twoFactorCode, setTwoFactorCode] = useState('')

  // Signup — formulaire court : prénom, nom, téléphone, email (optionnel), mot de passe.
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '' })
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const switchMode = (m: Mode) => {
    setMode(m)
    setError('')
    setShowPwd(false)
    setTwoFactorRequired(false)
    setTwoFactorCode('')
    // garde l'URL cohérente avec le mode affiché, sans recharger la page,
    // en conservant la destination de retour (?next=) s'il y en a une.
    const next = searchParams.get('next')
    const suffix = next ? `?next=${encodeURIComponent(next)}` : ''
    navigate(`${m === 'login' ? '/connexion' : '/inscription'}${suffix}`, { replace: true })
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
      navigate(destinationFor(data.user.role))
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? (twoFactorRequired ? 'Code invalide.' : 'Email ou mot de passe incorrect.'))
    } finally { setLoading(false) }
  }

  // ── Handler signup ──────────────────────────────────────────────
  // Inscription simple : on crée le compte et on connecte immédiatement.
  // La double authentification (Google Authenticator) est OPTIONNELLE et
  // s'active plus tard depuis l'espace compte — on ne l'impose plus ici.
  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (form.password.length < 8 || !/(?=.*[A-Za-z])(?=.*\d)/.test(form.password)) {
      setError('Mot de passe : 8 caractères min., avec au moins une lettre et un chiffre.'); return
    }
    setLoading(true); setError('')
    try {
      const { data } = await authService.register({
        firstName: form.firstName, lastName: form.lastName,
        email: form.email || undefined, phone: form.phone, password: form.password,
      })
      setAuth(data.user, data.tokens.accessToken, data.tokens.refreshToken)
      navigate(destinationFor(data.user.role))
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Erreur lors de l\'inscription')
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
    <div style={{ minHeight: 'calc(100dvh - 76px)', position: 'relative', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '24px 20px', overflow: 'hidden' }} className="lun-auth">
      {/* Image en arrière-plan plein écran — crossfade selon le mode */}
      <div aria-hidden style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: 'linear-gradient(165deg, #B0735C 0%, #7c4a3a 55%, #3C1E18 100%)' }}>
        <AnimatePresence mode="wait">
          <motion.img
            key={panel.img}
            src={panel.img} alt=""
            fetchPriority="high" decoding="async"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
            initial={reduce ? undefined : { opacity: 0 }}
            animate={reduce ? undefined : { opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.5 }}
          />
        </AnimatePresence>
        {/* Voile sombre pour garder le formulaire lisible par-dessus la photo */}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(165deg, rgba(40,18,14,.45) 0%, rgba(40,18,14,.60) 100%)' }} />
      </div>

      {/* Formulaire — carte centrée par-dessus l'image */}
      <div className="lun-auth-card" style={{ position: 'relative', width: '100%', maxWidth: isLogin ? 420 : 440, background: 'rgba(255,255,255,.38)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,.35)', borderRadius: 'var(--r-lg, 20px)', boxShadow: '0 24px 60px rgba(20,10,16,.45)', padding: '26px 30px' }}>
        <div style={{ width: '100%', margin: '0 auto' }}>
          <div className="lun-auth-logo" style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}><Link to="/" aria-label="Retour à l'accueil LUNARIA"><Logo /></Link></div>

          {/* Bascule Connexion / Inscription */}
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

          <AnimatePresence mode="wait">
            <motion.div key={mode} {...anim}>
              {isLogin ? (
                <>
                  <div className="eyebrow" style={{ color: 'var(--night)' }}>Connexion</div>
                  <h1 className="display" style={{ fontSize: 34, margin: '6px 0 18px' }}>Bon retour</h1>
                  {searchParams.get('expired') === '1' && (
                    <div role="status" style={{ background: 'var(--coral-soft)', border: '1px solid rgba(255,45,142,.25)', color: 'var(--night)', padding: '10px 14px', borderRadius: 'var(--r-md)', fontSize: 13.5, marginBottom: 16 }}>
                      Votre session a expiré. Reconnectez-vous pour retrouver vos favoris, votre panier et vos commandes.
                    </div>
                  )}

                  {!twoFactorRequired && (
                    <GoogleButton separator="below" onDone={(u) => navigate(destinationFor(u.role))} />
                  )}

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
                    {!twoFactorRequired && (
                      <div style={{ textAlign: 'right', marginTop: -6 }}>
                        <Link to="/mot-de-passe-oublie" style={{ fontSize: 13, color: 'var(--night)', fontWeight: 600 }}>
                          Mot de passe oublié ?
                        </Link>
                      </div>
                    )}
                    {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5 }}>{error}</p>}
                    <button type="submit" disabled={loading} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
                      {loading ? 'Connexion…' : twoFactorRequired ? 'Vérifier le code' : 'Se connecter'}
                    </button>
                  </form>

                  <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--ink)', fontWeight: 500, marginTop: 24 }}>
                    Pas encore de compte ?{' '}
                    <button type="button" onClick={() => switchMode('signup')} style={{ color: 'var(--night)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}>S'inscrire</button>
                  </p>
                </>
              ) : (
                <>
                  <div className="eyebrow" style={{ color: 'var(--night)' }}>Inscription</div>
                  <h1 className="display" style={{ fontSize: 34, margin: '6px 0 16px' }}>Créer mon compte</h1>

                  {/* Un clic : le profil est créé avec les infos Google, à compléter au besoin. */}
                  <GoogleButton text="signup_with" separator="below" onDone={(u) => navigate(destinationFor(u.role))} />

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
                        <input type={showPwd ? 'text' : 'password'} autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => set('password', e.target.value)} className="field" placeholder="••••••••" style={{ paddingRight: 44 }} />
                        <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
                          <Icon name="eye" size={17} color="var(--muted-2)" />
                        </button>
                      </div>
                    </div>
                    {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5 }}>{error}</p>}
                    <button type="submit" disabled={loading} className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 4 }}>
                      {loading ? 'Création…' : 'Créer mon compte'}
                    </button>
                    <p style={{ margin: 0, textAlign: 'center', fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted)' }}>
                      En créant un compte, vous acceptez nos <Link to="/cgv" style={{ color: 'var(--night)', fontWeight: 600 }}>conditions générales</Link> et
                      notre <Link to="/confidentialite" style={{ color: 'var(--night)', fontWeight: 600 }}>politique de confidentialité</Link>.
                    </p>
                  </form>

                  <p style={{ textAlign: 'center', fontSize: 14, color: 'var(--ink)', fontWeight: 500, marginTop: 16 }}>
                    Déjà un compte ?{' '}
                    <button type="button" onClick={() => switchMode('login')} style={{ color: 'var(--night)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}>Se connecter</button>
                  </p>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <style>{`.lun-auth .btn-primary{background:var(--night) !important;box-shadow:0 8px 20px rgba(43,20,36,.24) !important;}.lun-auth .btn-primary:hover{filter:brightness(.93);}@media (max-width: 520px) { .lun-auth-card { padding: 24px 20px !important; border-radius: 16px !important; } }`}</style>
    </div>
  )
}
