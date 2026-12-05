import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import PhoneInput from '@/components/ui/PhoneInput'
import DeliveryZonePicker from '@/components/checkout/DeliveryZonePicker'
import PaymentLogos from '@/components/checkout/PaymentLogos'
import { useCartStore } from '@/stores/useCartStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'
import { ordersService } from '@/services/orders.service'
import { isItemUnavailable } from '@/utils/cartAvailability'
import { paymentsService } from '@/services/payments.service'
import { authService } from '@/services/auth.service'
import { promosService, type PromoValidation } from '@/services/promos.service'
// QR d'encaissement espèces — DÉSACTIVÉ (à réactiver plus tard).
// import CashQRModal from '@/components/payment/CashQRModal'
import type { DeliveryZoneQuote } from '@/services/deliveryZones.service'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

// Supplément de la prestation d'installation (doit rester aligné avec le
// backend : INSTALLATION_SURCHARGE dans orders.service.ts).
const INSTALLATION_SURCHARGE = 7000

// [icône, libellé, valeur, description du tarif]. Les frais de livraison
// dépendent désormais de la zone choisie (calcul auto), plus d'un forfait fixe.
const DELIVERY_TYPES: [string, string, string, string][] = [
  ['truck', 'Livraison à domicile', 'DOMICILE', 'Selon votre zone'],
  ['box', 'Retrait en boutique', 'RETRAIT_BOUTIQUE', 'Gratuit'],
  ['spark', 'Livraison + installation', 'INSTALLATION_SITE', `Zone + ${fmt(INSTALLATION_SURCHARGE)}`],
]
// Libellés qui reflètent la saisie côté client : le paiement réel n'a lieu
// qu'après ces étapes (fenêtre KKiaPay), donc aucune étape ne doit laisser
// croire que l'argent est déjà passé.
const STEPS = ['Livraison', 'Moyen de paiement', 'Récapitulatif']

export default function CheckoutPage() {
  const { items, total, clear } = useCartStore()
  const { user, isAuthenticated, setAuth } = useAuthStore()
  const toast = useToastStore()
  const navigate = useNavigate()
  // Commande SANS compte : visiteur non connecté (le compte invité sera créé à
  // la validation) ou invité déjà créé lors d'une commande précédente. Dans ce
  // cas : paiement en ligne uniquement et pas de code promo (règles serveur).
  const anonymous = !isAuthenticated
  const guestFlow = anonymous || !!user?.isGuest
  const [ident, setIdent] = useState({ firstName: '', lastName: '' })
  const [identError, setIdentError] = useState<string | null>(null)

  const [step, setStep] = useState(0)
  const [deliveryType, setDeliveryType] = useState('DOMICILE')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [addr, setAddr] = useState({ fullName: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim(), ville: 'Cotonou', indications: '' })
  const [zone, setZone] = useState<DeliveryZoneQuote | null>(null)
  const [zoneError, setZoneError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  // Mode de règlement : en ligne (KKiaPay) ou en espèces (encaissé par l'admin).
  const [payMode, setPayMode] = useState<'ONLINE' | 'CASH'>('ONLINE')
  // QR de paiement espèces — DÉSACTIVÉ (à réactiver plus tard).
  // const [cashQR, setCashQR] = useState<{ token: string; amount: number; orderId: string } | null>(null)
  // Code promo : saisie, remise validée par le serveur, erreur explicite.
  const [promoInput, setPromoInput] = useState('')
  const [promo, setPromo] = useState<PromoValidation | null>(null)
  const [promoError, setPromoError] = useState<string | null>(null)
  const [promoLoading, setPromoLoading] = useState(false)
  const set = (k: string, v: string) => setAddr((a) => ({ ...a, [k]: v }))

  // Une zone n'est requise que si on se déplace chez le client.
  const needsZone = deliveryType !== 'RETRAIT_BOUTIQUE'

  // Le sous-total peut changer APRÈS l'application du code (retrait d'un article
  // dans un autre onglet, panier resynchronisé…). Une remise en pourcentage
  // deviendrait fausse, et un montant minimum pourrait ne plus être atteint : le
  // backend refuserait alors la commande à la validation finale. On revalide
  // donc auprès du serveur à chaque variation du sous-total.
  // NB : déclaré AVANT les retours anticipés (panier vide / article indisponible)
  // — un hook doit être appelé dans le même ordre à chaque rendu.
  const promoCodeApplied = promo?.code
  useEffect(() => {
    if (!promoCodeApplied) return
    let cancelled = false
    promosService.validate(promoCodeApplied, total)
      .then(({ data }) => { if (!cancelled) setPromo(data) })
      .catch((err) => {
        if (cancelled) return
        const msg = (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message
        const text = Array.isArray(msg) ? msg[0] : msg
        setPromo(null)
        setPromoError(text || "Ce code n'est plus applicable à votre panier.")
      })
    return () => { cancelled = true }
  }, [total, promoCodeApplied])

  if (items.length === 0) {
    return (
      <div style={{ maxWidth: 700, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
        <Icon name="cart" size={48} color="var(--line)" />
        <p style={{ color: 'var(--muted)', margin: '16px 0' }}>Votre panier est vide</p>
        <button onClick={() => navigate('/catalogue')} className="btn btn-primary">Aller au catalogue</button>
      </div>
    )
  }

  // Un article devenu indisponible doit être traité AU PANIER, pas découvert
  // au moment de payer (le backend rejetterait la commande à la dernière
  // étape). On bloque l'entrée du checkout avec un renvoi clair vers le panier.
  if (items.some(isItemUnavailable)) {
    return (
      <div style={{ maxWidth: 700, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
        <Icon name="cart" size={48} color="var(--coral)" />
        <h2 className="serif" style={{ fontSize: 26, margin: '16px 0 8px' }}>Un article n'est plus disponible</h2>
        <p style={{ color: 'var(--muted)', margin: '0 0 24px' }}>
          Retirez les articles marqués « N'est plus disponible » dans votre panier pour finaliser votre commande.
        </p>
        <button onClick={() => navigate('/panier')} className="btn btn-primary btn-lg">Retourner au panier</button>
      </div>
    )
  }

  // Frais = 0 pour un retrait ; sinon frais de la zone (+ supplément si
  // installation). Le backend recalcule ce montant, ceci n'est qu'un aperçu.
  const zoneFee = zone?.fee ?? 0
  const fee = !needsZone ? 0 : zoneFee + (deliveryType === 'INSTALLATION_SITE' ? INSTALLATION_SURCHARGE : 0)
  // La remise porte sur le sous-total (jamais sur les frais de livraison) et ne
  // peut pas le dépasser — même borne que le backend (Math.min(discount, subtotal)),
  // sinon l'aperçu afficherait un total négatif que le serveur refuserait.
  const discount = Math.min(promo?.discount ?? 0, total)
  const grand = Math.max(0, total + fee - discount)

  // Applique un code : le serveur valide (validité, quota, montant minimum,
  // usage unique) et renvoie la remise. On ne calcule RIEN côté client.
  const applyPromo = async () => {
    const code = promoInput.trim()
    if (!code) return
    setPromoLoading(true)
    setPromoError(null)
    try {
      const { data } = await promosService.validate(code, total)
      setPromo(data)
      setPromoInput(data.code)
      toast.success('Code appliqué', `Remise de ${fmt(Math.min(data.discount, total))}.`)
    } catch (err) {
      // Message réel du backend (« Ce code a expiré », « Vous avez déjà utilisé
      // ce code », « Montant minimum requis : … ») plutôt qu'un texte générique.
      const msg = (err as { response?: { data?: { message?: string | string[] } } })
        ?.response?.data?.message
      const text = Array.isArray(msg) ? msg[0] : msg
      setPromo(null)
      setPromoError(text || 'Code promo invalide.')
    } finally { setPromoLoading(false) }
  }

  const removePromo = () => {
    setPromo(null)
    setPromoInput('')
    setPromoError(null)
  }

  // Étape 0 → 1 : bloque si une zone est requise mais non choisie.
  // Coordonnées d'un visiteur sans compte : prénom, nom et téléphone valides.
  const cleanPhone = phone.replace(/\s/g, '')
  const identValid = () => {
    if (!anonymous) return true
    if (!ident.firstName.trim() || !ident.lastName.trim()) {
      setIdentError('Indiquez votre prénom et votre nom.')
      return false
    }
    if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
      setIdentError('Indiquez un numéro de téléphone valide (pour la livraison et le suivi).')
      return false
    }
    setIdentError(null)
    return true
  }

  const goToPayment = () => {
    if (!identValid()) return
    if (needsZone && !zone) {
      setZoneError('Veuillez sélectionner votre zone de livraison.')
      return
    }
    setZoneError(null)
    setStep(1)
  }

  const placeOrder = async () => {
    if (!identValid()) { setStep(0); return }
    if (needsZone && !zone) {
      setStep(0)
      setZoneError('Veuillez sélectionner votre zone de livraison.')
      return
    }
    setLoading(true)
    try {
      // Sans compte : on crée d'abord le compte invité (prénom, nom, téléphone)
      // et on ouvre sa session ; la commande et le paiement suivent ensuite le
      // parcours normal. Le panier local n'est PAS fusionné côté serveur : il
      // est commandé juste après puis vidé.
      if (anonymous) {
        try {
          const { data } = await authService.guest({
            firstName: ident.firstName.trim(),
            lastName: ident.lastName.trim(),
            phone: cleanPhone,
          })
          setAuth(data.user, data.tokens.accessToken, data.tokens.refreshToken, { mergeCart: false })
        } catch (err) {
          const status = (err as { response?: { status?: number } })?.response?.status
          const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
          setStep(0)
          setIdentError(
            status === 409
              ? 'Un compte existe déjà avec ce numéro : connectez-vous pour commander (votre panier est conservé).'
              : (Array.isArray(msg) ? msg[0] : msg) || 'Impossible d’enregistrer vos coordonnées. Réessayez.',
          )
          return
        }
      }
      const fullName = anonymous ? `${ident.firstName.trim()} ${ident.lastName.trim()}` : addr.fullName
      const { data: order } = await ordersService.create({
        deliveryAddress: { ...addr, fullName, quartier: zone?.name ?? '', phone },
        deliveryType,
        deliveryZoneId: zone?._id,
        // On n'envoie QUE l'identifiant + la quantité : le backend re-résout
        // nom / prix / image depuis la base (source de vérité anti-fraude), donc
        // inutile — et risqué — de transmettre ces champs. En prime, ça évite
        // qu'une URL d'image externe très longue fasse échouer la validation
        // (@MaxLength) et casse la création de commande.
        items: items.map((i) => ({
          product: i.product?._id, service: i.service?._id,
          quantity: i.quantity,
          ...(i.balloonSize ? { balloonSize: i.balloonSize } : {}),
          ...(i.balloonBreakdown ? { balloonBreakdown: i.balloonBreakdown } : {}),
        })),
        subtotal: total, deliveryFee: fee, total: grand,
        // Le backend revalide le code et recalcule la remise lui-même : ce champ
        // n'est qu'une intention, jamais un montant imposé.
        ...(promo ? { promoCode: promo.code } : {}),
      } as never)
      clear()
      // On repart du montant renvoyé par le backend (source de vérité).
      const amount = order.total ?? grand
      if (payMode === 'CASH' && !guestFlow) {
        // Paiement en espèces : trace CASH en attente ; l'admin confirmera
        // l'encaissement via « Marquer encaissé » (/admin/paiements). La commande
        // reste « à régler » et ne peut passer à LIVRÉ qu'après confirmation.
        await paymentsService.initiateCash({ orderId: order._id, amount, type: 'COMMANDE' })
        toast.success('Commande enregistrée', 'À régler en espèces à la livraison.')
        navigate(`/compte/commandes/${order._id}`)
        // ─── QR d'encaissement (DÉSACTIVÉ, à réactiver plus tard) ───
        // const { data } = await paymentsService.initiateCash({ orderId: order._id, amount, type: 'COMMANDE' })
        // setCashQR({ token: data.confirmToken, amount: data.amount, orderId: order._id })
      } else {
        navigate(`/paiement/new?orderId=${order._id}&amount=${amount}`)
      }
    } catch (err) {
      // On remonte le message réel du backend (ex. « article plus disponible »,
      // « zone requise ») au lieu d'un texte générique qui masque la vraie cause.
      const msg =
        (err as { response?: { data?: { message?: string | string[] } } })
          ?.response?.data?.message
      const text = Array.isArray(msg) ? msg[0] : msg
      toast.error('Erreur', text || 'Impossible de créer la commande.')
    } finally { setLoading(false) }
  }

  const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }

  return (
    <div style={{ maxWidth: 1280, margin: '0 auto', padding: '40px 56px 64px' }} className="lun-co">
      {/* Progression */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 36, flexWrap: 'wrap' }}>
        {STEPS.map((s, i) => (
          <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 30, height: 30, borderRadius: '50%', background: i <= step ? 'var(--coral)' : 'var(--line)', color: i <= step ? '#fff' : 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>
                {i < step ? <Icon name="check" size={15} color="#fff" /> : i + 1}
              </span>
              <span style={{ fontSize: 14, fontWeight: i === step ? 700 : 500, color: i <= step ? 'var(--ink)' : 'var(--muted)' }}>{s}</span>
            </div>
            {i < STEPS.length - 1 && <div style={{ width: 50, height: 2, background: i < step ? 'var(--coral)' : 'var(--line)' }} />}
          </div>
        ))}
      </div>

      <div className="lun-co-grid" style={{ display: 'flex', gap: 40, alignItems: 'flex-start' }}>
        <div style={{ flex: 1.5 }}>
          {step === 0 && (
            <>
              {anonymous && (
                <div className="card" style={{ padding: 22, border: '1px solid var(--line-2)', marginBottom: 28 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
                    <h2 className="serif" style={{ fontSize: 24, fontWeight: 600, margin: 0 }}>Vos coordonnées</h2>
                    <Link to="/connexion?next=%2Fcommande" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--coral-deep)' }}>Déjà client ? Se connecter</Link>
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 16px', lineHeight: 1.5 }}>
                    Pas besoin de créer un compte pour commander. Vous pourrez le finaliser après le paiement pour suivre vos commandes partout.
                  </p>
                  <div className="lun-co-ident" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                    <div><label style={lbl} htmlFor="co-first">Prénom</label><input id="co-first" className="field" autoComplete="given-name" spellCheck={false} value={ident.firstName} onChange={(e) => { setIdent((v) => ({ ...v, firstName: e.target.value })); setIdentError(null) }} /></div>
                    <div><label style={lbl} htmlFor="co-last">Nom</label><input id="co-last" className="field" autoComplete="family-name" spellCheck={false} value={ident.lastName} onChange={(e) => { setIdent((v) => ({ ...v, lastName: e.target.value })); setIdentError(null) }} /></div>
                    <div style={{ gridColumn: '1 / -1' }}><label style={lbl}>Téléphone (MTN / Moov)</label><PhoneInput value={phone} onChange={(v) => { setPhone(v); setIdentError(null) }} required /></div>
                  </div>
                  {identError && <p role="alert" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--coral-deep)' }}>{identError}</p>}
                </div>
              )}
              <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Mode de livraison</h2>
              <div className="lun-co-modes" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 32 }}>
                {DELIVERY_TYPES.map(([ic, t, val, p]) => {
                  const on = deliveryType === val
                  return (
                    <button key={val} onClick={() => { setDeliveryType(val); setZoneError(null) }} style={{ textAlign: 'left', border: `1.5px solid ${on ? 'var(--coral)' : 'var(--line)'}`, borderRadius: 'var(--r-md)', padding: '18px 16px', background: on ? 'var(--coral-soft)' : 'var(--paper)', cursor: 'pointer' }}>
                      <Icon name={ic} size={22} color={on ? 'var(--coral)' : 'var(--ink)'} />
                      <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 10 }}>{t}</div>
                      <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>{p}</div>
                    </button>
                  )
                })}
              </div>
              {needsZone && (
                <>
                  <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Adresse de livraison</h2>
                  {/* Sans compte, nom et téléphone viennent de « Vos coordonnées ». */}
                  {!anonymous && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                      <div><label style={lbl}>Nom complet</label><input className="field" spellCheck={false} autoComplete="name" value={addr.fullName} onChange={(e) => set('fullName', e.target.value)} /></div>
                      <div><label style={lbl}>Téléphone</label><PhoneInput value={phone} onChange={setPhone} /></div>
                    </div>
                  )}
                  <div style={{ marginBottom: 16 }}>
                    <label style={lbl}>Zone de livraison</label>
                    <DeliveryZonePicker value={zone} onChange={(z) => { setZone(z); if (z) setZoneError(null) }} error={zoneError} />
                  </div>
                  <div style={{ marginBottom: 16 }}>
                    <label style={lbl}>Ville</label>
                    <input className="field" spellCheck={false} autoComplete="address-level2" value={addr.ville} onChange={(e) => set('ville', e.target.value)} />
                  </div>
                  <div><label style={lbl}>Repère / instructions</label><input className="field" spellCheck={false} value={addr.indications} onChange={(e) => set('indications', e.target.value)} placeholder="Ex : portail bleu, en face de la pharmacie…" /></div>
                </>
              )}
              <button onClick={goToPayment} className="btn btn-primary btn-lg" style={{ marginTop: 24, width: '100%' }}>Continuer vers le paiement</button>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Moyen de paiement</h2>

              {/* Carte moyens de paiement — design épuré */}
              <div className="card" style={{ padding: 26, border: '1px solid var(--line-2)', textAlign: 'center' }}>
                {/* Badge sécurité, sobre et centré */}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '6px 14px', borderRadius: 'var(--r-pill)', background: '#e9f9f0', marginBottom: 20 }}>
                  <Icon name="shield" size={15} color="#1a7a43" />
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#1a7a43' }}>Paiement 100 % sécurisé</span>
                </div>

                {/* Logos des moyens de paiement, centrés */}
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <PaymentLogos />
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 14 }}>
                  Choisissez votre moyen de paiement à l'étape suivante.
                </div>

                {/* Note frais — discrète, sans fond criard */}
                <div style={{ fontSize: 12, color: 'var(--muted-2)', marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--line-2)' }}>
                  Des frais opérateur d'environ <strong>1,9 %</strong> peuvent s'ajouter ; le total exact s'affiche avant validation.
                </div>
              </div>

              <div style={{ marginTop: 20 }}>
                <label style={lbl}>Téléphone de contact</label>
                <PhoneInput value={phone} onChange={setPhone} />
              </div>
              <div className="lun-co-actions" style={{ display: 'flex', gap: 12, marginTop: 28 }}>
                <button onClick={() => setStep(0)} className="btn btn-ghost btn-lg">Retour</button>
                <button onClick={() => setStep(2)} className="btn btn-primary btn-lg" style={{ flex: 1 }}>Vérifier ma commande</button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Récapitulatif</h2>
              <div className="card" style={{ padding: 24 }}>
                {(anonymous ? `${ident.firstName} ${ident.lastName}`.trim() : addr.fullName) && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 12 }}>
                    <span style={{ color: 'var(--muted)' }}>Nom</span>
                    <span style={{ fontWeight: 600 }}>{anonymous ? `${ident.firstName} ${ident.lastName}`.trim() : addr.fullName}</span>
                  </div>
                )}
                {phone && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 12 }}>
                    <span style={{ color: 'var(--muted)' }}>Téléphone</span>
                    <span style={{ fontWeight: 600 }}>{phone}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 12 }}>
                  <span style={{ color: 'var(--muted)' }}>Livraison</span>
                  <span style={{ fontWeight: 600 }}>{DELIVERY_TYPES.find((d) => d[2] === deliveryType)![1]}</span>
                </div>
                {needsZone && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 12 }}>
                    <span style={{ color: 'var(--muted)' }}>Adresse</span>
                    <span style={{ fontWeight: 600, textAlign: 'right' }}>{[zone?.name, addr.ville].filter(Boolean).join(', ') || '—'}</span>
                  </div>
                )}
                {promo && discount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 12 }}>
                    <span style={{ color: 'var(--muted)' }}>Code promo</span>
                    <span style={{ fontWeight: 600, color: '#1a7a43' }}>{promo.code} · −{fmt(discount)}</span>
                  </div>
                )}
                {/* Choix du mode de règlement */}
                <div style={{ borderTop: '1px solid var(--line)', marginTop: 4, paddingTop: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Comment souhaitez-vous payer ?</div>
                  <div style={{ display: 'grid', gap: 10 }}>
                    {([
                      ['ONLINE', 'card', 'Payer en ligne', 'Mobile Money ou carte · immédiat et sécurisé'],
                      ['CASH', 'truck', 'Payer en espèces', 'À la livraison ou à la boutique'],
                    ] as const).filter(([mode]) => !(guestFlow && mode === 'CASH')).map(([mode, ic, title, sub]) => {
                      const on = payMode === mode
                      return (
                        <button key={mode} type="button" onClick={() => setPayMode(mode)}
                          style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '12px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                            border: on ? '2px solid var(--coral)' : '1px solid var(--line)', background: on ? 'var(--coral-soft)' : 'var(--paper)' }}>
                          <div style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, background: on ? 'var(--coral)' : 'var(--ivory-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Icon name={ic} size={18} color={on ? '#fff' : 'var(--muted)'} />
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: 14 }}>{title}</div>
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{sub}</div>
                          </div>
                          <div style={{ width: 18, height: 18, borderRadius: '50%', flexShrink: 0, border: on ? '5px solid var(--coral)' : '2px solid var(--line)' }} />
                        </button>
                      )
                    })}
                  </div>
                </div>

                {guestFlow && (
                  <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '10px 0 0', lineHeight: 1.5 }}>
                    Le paiement en espèces est réservé aux clients ayant un compte. <Link to="/connexion?next=%2Fcommande" style={{ color: 'var(--coral-deep)', fontWeight: 600 }}>Se connecter</Link>
                  </p>
                )}
                {(payMode === 'ONLINE' || guestFlow) && (
                  <div style={{ borderTop: '1px solid var(--line)', marginTop: 14, paddingTop: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#1a7a43', marginBottom: 10 }}>
                      <Icon name="shield" size={15} color="#3ec47a" /> Paiement sécurisé
                    </div>
                    <PaymentLogos size="sm" />
                  </div>
                )}
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 12, lineHeight: 1.5 }}>
                {payMode === 'ONLINE' || guestFlow
                  ? <>En cliquant sur « Payer », une fenêtre sécurisée s'ouvrira pour régler votre commande. Elle reste <strong>en attente</strong> tant que le paiement n'est pas confirmé.</>
                  : <>Votre commande sera enregistrée et réglée <strong>en espèces</strong> à la livraison ou en boutique. Elle reste <strong>en attente</strong> jusqu'à l'encaissement.</>}
              </p>
              <div className="lun-co-actions" style={{ display: 'flex', gap: 12, marginTop: 16 }}>
                <button onClick={() => setStep(1)} className="btn btn-ghost btn-lg">Retour</button>
                <button onClick={placeOrder} disabled={loading} className="btn btn-primary btn-lg" style={{ flex: 1 }}>
                  {loading ? 'Enregistrement…' : payMode === 'ONLINE' || guestFlow ? `Payer ${fmt(grand)}` : `Commander (${fmt(grand)} en espèces)`}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Récap */}
        <div style={{ flex: 1, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 'var(--r-lg)', padding: 26, boxShadow: 'var(--sh-sm)' }} className="lun-co-recap">
          <h3 className="serif" style={{ fontSize: 22, fontWeight: 600, margin: '0 0 16px' }}>Votre commande</h3>
          {items.map((i) => (
            <div key={i._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 10 }}>
              <span style={{ color: 'var(--muted)' }}>{(i.product?.name ?? i.service?.name)} ×{i.quantity}</span>
              <span style={{ fontWeight: 600 }}>{fmt(i.price * i.quantity)}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 10, color: 'var(--muted)' }}>
            <span>Livraison</span><span>{fee === 0 ? 'Gratuit' : fmt(fee)}</span>
          </div>

          {/* ─── Code promo ─── */}
          <div style={{ borderTop: '1px solid var(--line-2)', marginTop: 14, paddingTop: 14 }}>
            {guestFlow ? (
              // Codes promo : un usage par COMPTE (règle serveur) — sans compte,
              // la limite serait contournable.
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.5 }}>
                Un code promo ? <Link to="/connexion?next=%2Fcommande" style={{ color: 'var(--coral-deep)', fontWeight: 600 }}>Connectez-vous</Link> ou <Link to="/inscription?next=%2Fcommande" style={{ color: 'var(--coral-deep)', fontWeight: 600 }}>créez un compte</Link> pour l'utiliser.
              </p>
            ) : promo ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 'var(--r-md)', background: '#e9f9f0', border: '1px solid #b7e6cb' }}>
                <Icon name="check" size={16} color="#1a7a43" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#1a7a43' }}>{promo.code}</div>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {promo.type === 'POURCENTAGE' ? `−${promo.value} % appliqués` : `−${fmt(promo.value)} appliqués`}
                  </div>
                </div>
                <button type="button" onClick={removePromo} className="lun-icon-btn" aria-label="Retirer le code promo" title="Retirer le code">
                  <Icon name="trash" size={16} color="var(--muted)" />
                </button>
              </div>
            ) : (
              <>
                <label style={{ ...lbl, marginBottom: 8 }}>Code promo</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="field"
                    style={{ flex: 1, minWidth: 0, textTransform: 'uppercase' }}
                    spellCheck={false}
                    autoCapitalize="characters"
                    placeholder="Ex : BIENVENUE10"
                    value={promoInput}
                    onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(null) }}
                    // Entrée valide le code sans soumettre le reste du checkout.
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo() } }}
                  />
                  <button
                    type="button"
                    onClick={applyPromo}
                    disabled={promoLoading || !promoInput.trim()}
                    className="btn btn-ghost"
                    style={{ flexShrink: 0 }}
                  >
                    {promoLoading ? '…' : 'Appliquer'}
                  </button>
                </div>
                {promoError && (
                  <div style={{ fontSize: 12.5, color: 'var(--coral-deep)', marginTop: 8 }}>{promoError}</div>
                )}
              </>
            )}
          </div>

          {discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginTop: 12, fontWeight: 600, color: '#1a7a43' }}>
              <span>Remise</span><span>−{fmt(discount)}</span>
            </div>
          )}
          <hr className="divider" style={{ margin: '14px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontWeight: 700 }}>Total</span><span className="display" style={{ fontSize: 30 }}>{fmt(grand)}</span>
          </div>
        </div>
      </div>

      <style>{`@media (max-width: 900px) {
        .lun-co { padding: 32px 20px !important; }
        /* En colonne, on force les 2 blocs (formulaire + récap) à 100 % et à
           pouvoir rétrécir (min-width:0) : sinon ils prenaient leur largeur de
           contenu et DÉBORDAIENT à droite hors de l'écran. */
        .lun-co-grid { flex-direction: column !important; }
        .lun-co-grid > * { width: 100% !important; min-width: 0 !important; max-width: 100% !important; }
        /* En colonne, le récap « Votre commande » passe AVANT le formulaire
           (donc avant la carte « Paiement sécurisé ») : le client voit d'abord
           ce qu'il paie. */
        .lun-co-recap { order: -1; }
        /* Boutons d'étape : empilés pleine largeur, action principale AU-DESSUS
           de « Retour » (plus de bouton coincé à moitié hors gabarit). */
        .lun-co-actions { flex-direction: column-reverse !important; }
        .lun-co-actions .btn { width: 100% !important; }
        .lun-co-modes { grid-template-columns: 1fr !important; }
        .lun-co-ident { grid-template-columns: 1fr !important; }
        .lun-co-recap { width: 100%; }
      }`}</style>

      {/* QR d'encaissement espèces — DÉSACTIVÉ (à réactiver plus tard) :
      <CashQRModal
        open={!!cashQR}
        token={cashQR?.token ?? ''}
        amount={cashQR?.amount ?? 0}
        onClose={() => { const oid = cashQR?.orderId; setCashQR(null); if (oid) navigate(`/compte/commandes/${oid}`) }}
      /> */}
    </div>
  )
}
