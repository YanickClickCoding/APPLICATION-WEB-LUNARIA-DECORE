import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'
import { AccountSidebar } from './AccountPage'
import GuestAccountCard from '@/components/account/GuestAccountCard'
import PhoneInput from '@/components/ui/PhoneInput'
import { authService } from '@/services/auth.service'
import api from '@/services/api'

export default function ProfilePage() {
  const { user, setUser } = useAuthStore()
  const toast = useToastStore()

  // ── Photo de profil (avatar) ────────────────────────────────────────
  const fileRef = useRef<HTMLInputElement>(null)
  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      // 1) envoie l'image → URL Cloudinary
      const up = await api.post<{ url: string }>('/upload/avatar', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      // 2) enregistre l'URL sur le profil
      const res = await api.patch('/users/me', { avatar: up.data.url })
      return res.data
    },
    onSuccess: (data) => { setUser(data as never); toast.success('Photo de profil mise à jour') },
    onError: () => toast.error('Erreur', 'Impossible de mettre à jour la photo (formats : JPG, PNG, WebP).'),
  })

  const removeAvatar = useMutation({
    mutationFn: () => api.patch('/users/me', { avatar: '' }),
    onSuccess: (r) => { setUser(r.data as never); toast.success('Photo retirée') },
    onError: () => toast.error('Erreur', 'Action impossible.'),
  })

  const onPickAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permet de re-choisir le même fichier
    if (!file) return
    if (!/^image\/(jpe?g|png|webp)$/i.test(file.type)) {
      toast.error('Format non supporté', 'Choisissez une image JPG, PNG ou WebP.'); return
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error('Image trop lourde', 'Maximum 4 Mo.'); return
    }
    uploadAvatar.mutate(file)
  }
  const [form, setForm] = useState({
    firstName: user?.firstName ?? '', lastName: user?.lastName ?? '', email: user?.email ?? '', phone: '',
    quartier: user?.address?.quartier ?? '', ville: user?.address?.ville ?? '', commune: user?.address?.commune ?? '', indications: user?.address?.indications ?? '',
  })
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  // Le bouton « Enregistrer » n'est actif que si au moins un champ a changé par
  // rapport aux valeurs actuelles du profil (comparaison champ à champ).
  const isDirty =
    form.firstName !== (user?.firstName ?? '') ||
    form.lastName !== (user?.lastName ?? '') ||
    form.email !== (user?.email ?? '') ||
    form.phone.replace(/\D/g, '').length > 3 ||
    form.quartier !== (user?.address?.quartier ?? '') ||
    form.ville !== (user?.address?.ville ?? '') ||
    form.commune !== (user?.address?.commune ?? '') ||
    form.indications !== (user?.address?.indications ?? '')

  const save = useMutation({
    mutationFn: () => api.patch('/users/me', {
      firstName: form.firstName, lastName: form.lastName, email: form.email || undefined,
      // Numéro : seulement pour un compte qui n'en a pas encore (créé via Google).
      ...(!user?.phone && form.phone ? { phone: form.phone.replace(/\s/g, '') } : {}),
      address: { quartier: form.quartier, ville: form.ville, commune: form.commune, indications: form.indications },
    }),
    onSuccess: (r) => { setUser(r.data as never); setForm((f) => ({ ...f, phone: '' })); toast.success('Profil mis à jour') },
    onError: (err) => {
      const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
      toast.error('Erreur', (Array.isArray(msg) ? msg[0] : msg) || 'Enregistrement impossible.')
    },
  })

  // ── Double authentification (Google Authenticator) ──────────────────
  const [twoFaStep, setTwoFaStep] = useState<'idle' | 'setup' | 'disable'>('idle')
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')
  const [secretKey, setSecretKey] = useState('')
  const [secretCopied, setSecretCopied] = useState(false)
  const [twoFaCode, setTwoFaCode] = useState('')
  const [twoFaError, setTwoFaError] = useState('')

  const startSetup = useMutation({
    mutationFn: () => authService.setupTwoFactor(),
    onSuccess: (r) => { setQrCodeDataUrl(r.data.qrCodeDataUrl); setSecretKey(r.data.secret); setTwoFaStep('setup'); setTwoFaError('') },
    onError: () => toast.error('Erreur', 'Impossible de démarrer la configuration.'),
  })

  const confirmSetup = useMutation({
    mutationFn: () => authService.confirmTwoFactor(twoFaCode),
    onSuccess: () => {
      setUser({ ...user, twoFactorEnabled: true } as never)
      toast.success('Double authentification activée')
      setTwoFaStep('idle'); setTwoFaCode(''); setQrCodeDataUrl(''); setSecretKey('')
    },
    onError: (err: unknown) => setTwoFaError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Code invalide.'),
  })

  const disable2fa = useMutation({
    mutationFn: () => authService.disableTwoFactor(twoFaCode),
    onSuccess: () => {
      setUser({ ...user, twoFactorEnabled: false } as never)
      toast.success('Double authentification désactivée')
      setTwoFaStep('idle'); setTwoFaCode('')
    },
    onError: (err: unknown) => setTwoFaError((err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Code invalide.'),
  })

  const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }

  return (
    <div className="lun-acc">
      <AccountSidebar />
      <div style={{ flex: 1, minWidth: 0 }}>
        <h1 className="display" style={{ fontSize: 40, margin: '0 0 24px' }}>Mon profil</h1>

        {/* ── Photo de profil ── */}
        <div className="card" style={{ padding: 24, marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
            <Icon name="user" size={16} color="var(--coral)" />
            <h2 className="serif" style={{ fontSize: 20, fontWeight: 600 }}>Photo de profil</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
            <div style={{ width: 84, height: 84, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: 'var(--coral-soft)', color: 'var(--coral)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 30, border: '1px solid var(--line-2)' }}>
              {user?.avatar
                ? <img src={user.avatar} alt="Votre photo de profil" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : (user?.firstName?.[0]?.toUpperCase() ?? 'C')}
            </div>
            <div style={{ minWidth: 0 }}>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={onPickAvatar} style={{ display: 'none' }} />
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploadAvatar.isPending} className="btn btn-dark btn-sm">
                  {uploadAvatar.isPending ? 'Envoi…' : user?.avatar ? 'Changer la photo' : 'Ajouter une photo'}
                </button>
                {user?.avatar && (
                  <button type="button" onClick={() => removeAvatar.mutate()} disabled={removeAvatar.isPending} className="btn btn-ghost btn-sm">Retirer</button>
                )}
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--muted-2)', marginTop: 8 }}>
                JPG, PNG ou WebP · 4 Mo max. Elle apparaîtra sur vos avis publiés.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
          <div className="lun-profile-cards">
            <div className="card" style={{ padding: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}><Icon name="user" size={16} color="var(--coral)" /><h2 className="serif" style={{ fontSize: 20, fontWeight: 600 }}>Informations personnelles</h2></div>
              <div className="form-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div><label style={lbl}>Prénom</label><input className="field" value={form.firstName} onChange={(e) => set('firstName', e.target.value)} /></div>
                <div><label style={lbl}>Nom</label><input className="field" value={form.lastName} onChange={(e) => set('lastName', e.target.value)} /></div>
              </div>
              {/* Invité : l'email s'ajoute avec le mot de passe (carte « Finalisez votre compte »). */}
              {!user?.isGuest && (
                <div style={{ marginBottom: 14 }}><label style={lbl}>Email</label><input type="email" className="field" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="votre@email.com" /></div>
              )}
              {user?.phone ? (
                <div><label style={lbl}>Téléphone</label><input className="field" value={user.phone} disabled style={{ opacity: .5 }} /><p style={{ fontSize: 12, color: 'var(--muted-2)', marginTop: 6 }}>Le numéro ne peut pas être modifié.</p></div>
              ) : (
                // Compte créé via Google : le numéro reste à compléter.
                <div><label style={lbl}>Téléphone</label><PhoneInput value={form.phone} onChange={(v) => set('phone', v)} /><p style={{ fontSize: 12, color: 'var(--muted-2)', marginTop: 6 }}>Pour la livraison et le suivi de vos commandes.</p></div>
              )}
            </div>
            <div className="card" style={{ padding: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}><Icon name="pin" size={16} color="var(--coral)" /><h2 className="serif" style={{ fontSize: 20, fontWeight: 600 }}>Adresse de livraison</h2></div>
              <div className="form-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div><label style={lbl}>Quartier</label><input className="field" value={form.quartier} onChange={(e) => set('quartier', e.target.value)} placeholder="Fidjrossè" /></div>
                <div><label style={lbl}>Ville</label><input className="field" value={form.ville} onChange={(e) => set('ville', e.target.value)} /></div>
              </div>
              <div style={{ marginBottom: 14 }}><label style={lbl}>Commune</label><input className="field" value={form.commune} onChange={(e) => set('commune', e.target.value)} /></div>
              <div><label style={lbl}>Repère / instructions</label><input className="field" value={form.indications} onChange={(e) => set('indications', e.target.value)} placeholder="Près du carrefour…" /></div>
            </div>
          </div>
          <button type="submit" disabled={save.isPending || !isDirty} className="btn btn-primary btn-lg" style={{ marginTop: 20, opacity: !isDirty && !save.isPending ? 0.5 : 1 }}>
            {save.isPending ? 'Enregistrement…' : 'Enregistrer les modifications'}
          </button>
        </form>

        {/* Invité : pas de mot de passe, donc pas de 2FA — il finalise d'abord son compte. */}
        {user?.isGuest ? <GuestAccountCard style={{ marginTop: 20 }} /> : (
        <div className="card" style={{ padding: 24, marginTop: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}><Icon name="shield" size={16} color="var(--coral)" /><h2 className="serif" style={{ fontSize: 20, fontWeight: 600 }}>Sécurité</h2></div>

          {twoFaStep === 'idle' && (
            <>
              <p style={{ fontSize: 14, color: 'var(--ink)', marginBottom: 16 }}>
                {user?.twoFactorEnabled
                  ? 'La double authentification est activée sur votre compte via une application comme Google Authenticator.'
                  : 'Ajoutez une couche de sécurité supplémentaire avec une application d\'authentification (Google Authenticator, Authy…).'}
              </p>
              {user?.twoFactorEnabled ? (
                <button type="button" onClick={() => { setTwoFaStep('disable'); setTwoFaError('') }} className="btn btn-ghost btn-sm">Désactiver</button>
              ) : (
                <button type="button" onClick={() => startSetup.mutate()} disabled={startSetup.isPending} className="btn btn-dark btn-sm">
                  {startSetup.isPending ? 'Génération…' : 'Activer la double authentification'}
                </button>
              )}
            </>
          )}

          {twoFaStep === 'setup' && (
            <div>
              <p style={{ fontSize: 14, color: 'var(--ink)', marginBottom: 14 }}>
                Scannez ce QR code avec Google Authenticator (ou une app compatible), puis entrez le code à 6 chiffres généré.
              </p>
              {qrCodeDataUrl && <img src={qrCodeDataUrl} alt="QR code de configuration" style={{ width: 180, height: 180, marginBottom: 14 }} />}

              {/* Saisie manuelle : si l'utilisateur ne peut pas scanner (même appareil,
                  caméra HS…), il copie cette clé et la colle dans son app. */}
              {secretKey && (
                <div style={{ maxWidth: 340, marginBottom: 16 }}>
                  <label style={lbl}>Vous ne pouvez pas scanner ? Clé de configuration</label>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
                    <code style={{ flex: 1, display: 'flex', alignItems: 'center', background: 'var(--ivory-2)', border: '1px solid var(--line, rgba(0,0,0,.12))', borderRadius: 10, padding: '10px 12px', fontSize: 14, letterSpacing: 1, fontFamily: 'monospace', wordBreak: 'break-all', color: 'var(--ink)' }}>
                      {secretKey}
                    </code>
                    <button type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(secretKey)
                          setSecretCopied(true)
                          setTimeout(() => setSecretCopied(false), 2000)
                        } catch { /* clipboard indisponible : copie manuelle */ }
                      }}
                      className="btn" style={{ whiteSpace: 'nowrap', padding: '0 14px', border: '1px solid var(--night)', color: 'var(--night)', background: 'transparent', borderRadius: 10, fontWeight: 600, fontSize: 13 }}>
                      {secretCopied ? '✓ Copié' : 'Copier'}
                    </button>
                  </div>
                  <p style={{ fontSize: 12, color: 'var(--muted-2)', marginTop: 6 }}>
                    Dans l'app : « Saisir une clé de configuration », collez cette clé, type « Basé sur le temps ».
                  </p>
                </div>
              )}

              <div style={{ maxWidth: 200, marginBottom: 12 }}>
                <label style={lbl}>Code à 6 chiffres</label>
                <input type="text" inputMode="numeric" maxLength={6} value={twoFaCode} onChange={(e) => setTwoFaCode(e.target.value)} className="field" placeholder="123456" />
              </div>
              {twoFaError && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5, marginBottom: 12 }}>{twoFaError}</p>}
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" onClick={() => confirmSetup.mutate()} disabled={confirmSetup.isPending || twoFaCode.length !== 6} className="btn btn-primary btn-sm">
                  {confirmSetup.isPending ? 'Vérification…' : 'Confirmer'}
                </button>
                <button type="button" onClick={() => { setTwoFaStep('idle'); setTwoFaCode(''); setQrCodeDataUrl(''); setSecretKey('') }} className="btn btn-ghost btn-sm">Annuler</button>
              </div>
            </div>
          )}

          {twoFaStep === 'disable' && (
            <div>
              <p style={{ fontSize: 14, color: 'var(--muted)', marginBottom: 14 }}>
                Entrez un code de votre application d'authentification pour confirmer la désactivation.
              </p>
              <div style={{ maxWidth: 200, marginBottom: 12 }}>
                <label style={lbl}>Code à 6 chiffres</label>
                <input type="text" inputMode="numeric" maxLength={6} value={twoFaCode} onChange={(e) => setTwoFaCode(e.target.value)} className="field" placeholder="123456" />
              </div>
              {twoFaError && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5, marginBottom: 12 }}>{twoFaError}</p>}
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" onClick={() => disable2fa.mutate()} disabled={disable2fa.isPending || twoFaCode.length !== 6} className="btn btn-ghost btn-sm lun-btn-danger">
                  {disable2fa.isPending ? 'Désactivation…' : 'Confirmer la désactivation'}
                </button>
                <button type="button" onClick={() => { setTwoFaStep('idle'); setTwoFaCode('') }} className="btn btn-ghost btn-sm">Annuler</button>
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  )
}
