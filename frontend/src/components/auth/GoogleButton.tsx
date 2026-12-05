import { useEffect, useRef, useState } from 'react'
import { authService } from '@/services/auth.service'
import { useAuthStore } from '@/stores/useAuthStore'
import type { User } from '@/types'

/**
 * Bouton « Continuer avec Google » (Google Identity Services, bouton officiel).
 *
 * Google renvoie un jeton d'identité signé ; le backend le vérifie, puis
 * connecte le compte existant ou crée le profil immédiatement (prénom, nom,
 * email, photo). Si le compte a la double authentification, on demande le
 * code Google Authenticator avant d'ouvrir la session.
 *
 * mode « link » : un INVITÉ connecté (commande sans compte) transforme son
 * compte en compte Google, en gardant ses commandes.
 *
 * Rien ne s'affiche tant que GOOGLE_CLIENT_ID n'est pas configuré côté API.
 */

interface GsiCredentialResponse { credential?: string }
interface GoogleAccountsId {
  initialize: (o: { client_id: string; callback: (r: GsiCredentialResponse) => void; ux_mode?: string; context?: string }) => void
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void
}
declare global {
  interface Window { google?: { accounts?: { id?: GoogleAccountsId } } }
}

const GSI_SRC = 'https://accounts.google.com/gsi/client'
let gsiPromise: Promise<void> | null = null
let clientIdPromise: Promise<string | null> | null = null

function loadGsi(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  gsiPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = GSI_SRC
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => { gsiPromise = null; reject(new Error('Google indisponible')) }
    document.head.appendChild(s)
  })
  return gsiPromise
}

function getClientId(): Promise<string | null> {
  clientIdPromise ??= authService.googleConfig()
    .then((r) => r.data.clientId)
    .catch(() => { clientIdPromise = null; return null })
  return clientIdPromise
}

interface Props {
  mode?: 'login' | 'link'
  /** Libellé Google : « Continuer avec Google » (défaut) ou « S'inscrire avec Google ». */
  text?: 'continue_with' | 'signup_with' | 'signin_with'
  onDone?: (user: User) => void
  /** Séparateur « ou » affiché sous le bouton. */
  separator?: 'below' | 'above' | 'none'
}

export default function GoogleButton({ mode = 'login', text = 'continue_with', onDone, separator = 'none' }: Props) {
  const setAuth = useAuthStore((s) => s.setAuth)
  const holder = useRef<HTMLDivElement>(null)
  const [clientId, setClientId] = useState<string | null>(null)
  const [credential, setCredential] = useState<string | null>(null) // en attente du code 2FA
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Le callback Google est figé à l'initialisation : on passe par une ref.
  const submitRef = useRef<(c: string, code?: string) => void>(() => {})

  const submit = async (cred: string, twoFactorCode?: string) => {
    setBusy(true)
    setError(null)
    try {
      const call = mode === 'link' ? authService.googleLink : authService.google
      const { data } = await call(cred, twoFactorCode)
      if ('requiresTwoFactor' in data) { setCredential(cred); return }
      setCredential(null)
      setAuth(data.user, data.tokens.accessToken, data.tokens.refreshToken)
      onDone?.(data.user)
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
      setError((Array.isArray(msg) ? msg[0] : msg) || 'Connexion Google impossible. Réessayez.')
    } finally { setBusy(false) }
  }
  useEffect(() => { submitRef.current = submit })

  // 1) Récupérer l'ID client (le conteneur n'est rendu qu'une fois connu).
  useEffect(() => {
    let alive = true
    getClientId().then((id) => { if (alive && id) setClientId(id) })
    return () => { alive = false }
  }, [])

  // 2) Dessiner le bouton APRÈS le rendu du conteneur. Ne pas le faire dans
  //    l'étape 1 : quand le script Google est déjà chargé (navigation interne,
  //    2e visite), loadGsi() se résout avant que React ait affiché le
  //    conteneur, holder.current est null et le bouton n'apparaît jamais.
  useEffect(() => {
    if (!clientId) return
    let alive = true
    loadGsi().then(() => {
      const gid = window.google?.accounts?.id
      const el = holder.current
      if (!alive || !gid || !el) return
      gid.initialize({
        client_id: clientId,
        callback: (r) => { if (r.credential) submitRef.current(r.credential) },
        context: mode === 'link' ? 'use' : 'signin',
      })
      el.replaceChildren()
      const width = Math.min(400, Math.max(220, el.offsetWidth || 320))
      gid.renderButton(el, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'pill',
        text, logo_alignment: 'center', width, locale: 'fr',
      })
    }).catch(() => {})
    return () => { alive = false }
  }, [clientId, mode, text])

  if (!clientId) return null

  const sep = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '16px 0', color: 'var(--muted-2)', fontSize: 12.5 }}>
      <span style={{ flex: 1, height: 1, background: 'var(--line)' }} /> ou <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
    </div>
  )

  return (
    <div>
      {separator === 'above' && sep}
      <div ref={holder} style={{ display: 'flex', justifyContent: 'center', minHeight: 44, opacity: busy ? 0.6 : 1, pointerEvents: busy ? 'none' : 'auto' }} />
      {credential && (
        <form
          onSubmit={(e) => { e.preventDefault(); if (code.trim()) submit(credential, code.trim()) }}
          style={{ marginTop: 14, display: 'grid', gap: 8 }}
        >
          <label htmlFor="g-2fa" style={{ fontSize: 13, color: 'var(--muted)' }}>
            Votre compte est protégé : saisissez le code de Google Authenticator.
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="g-2fa" className="field" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" style={{ flex: 1, minWidth: 0 }} />
            <button type="submit" className="btn btn-primary" disabled={busy || code.length < 6}>Valider</button>
          </div>
        </form>
      )}
      {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--coral-deep)', textAlign: 'center' }}>{error}</p>}
      {separator === 'below' && sep}
    </div>
  )
}
