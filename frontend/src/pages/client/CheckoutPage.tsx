import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import PhoneInput from '@/components/ui/PhoneInput'
import DeliveryZonePicker from '@/components/checkout/DeliveryZonePicker'
import PaymentForm, { type PayChoice } from '@/components/checkout/PaymentForm'
import GoogleButton from '@/components/auth/GoogleButton'
import { useCartStore } from '@/stores/useCartStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'
import { ordersService } from '@/services/orders.service'
import { isItemUnavailable } from '@/utils/cartAvailability'
import { paymentsService } from '@/services/payments.service'
import { authService } from '@/services/auth.service'
import { promosService, type PromoValidation } from '@/services/promos.service'
import { savePayPref } from '@/lib/payPref'
import api from '@/services/api'
import type { DeliveryZoneQuote } from '@/services/deliveryZones.service'
import type { User } from '@/types'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

// Supplément de la prestation d'installation (doit rester aligné avec le
// backend : INSTALLATION_SURCHARGE dans orders.service.ts).
const INSTALLATION_SURCHARGE = 7000

// [icône, libellé, valeur, description du tarif]. Les frais de livraison
// dépendent de la zone choisie (calcul auto).
const DELIVERY_TYPES: [string, string, string, string][] = [
  ['truck', 'Livraison à domicile', 'DOMICILE', 'Selon votre zone'],
  ['box', 'Retrait en boutique', 'RETRAIT_BOUTIQUE', 'Gratuit'],
  ['spark', 'Livraison + installation', 'INSTALLATION_SITE', `Zone + ${fmt(INSTALLATION_SURCHARGE)}`],
]
// Deux étapes : la livraison, puis le formulaire de paiement (pays, moyen,
// numéro). La demande de paiement part ensuite directement sur le téléphone (SasPay).
const STEPS = ['Livraison', 'Paiement']

const apiMessage = (err: unknown) => {
  const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
  return Array.isArray(msg) ? msg[0] : msg
}

export default function CheckoutPage() {
  const { items, total, clear } = useCartStore()
  const { user, isAuthenticated, setAuth, setUser } = useAuthStore()
  const toast = useToastStore()
  const navigate = useNavigate()
  // Commande SANS compte : visiteur non connecté (le compte invité sera créé au
  // paiement) ou invité déjà créé lors d'une commande précédente. Dans ce
  // cas : paiement en ligne uniquement et pas de code promo (règles serveur).
  const anonymous = !isAuthenticated
  const guestFlow = anonymous || !!user?.isGuest

  const [step, setStep] = useState(0)
  const [deliveryType, setDeliveryType] = useState('DOMICILE')
  // Personne à livrer : nom + téléphone sur place (facultatif : à défaut, le
  // numéro de paiement sert de contact).
  const [addr, setAddr] = useState({ fullName: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim().replace(/^Client$/, ''), ville: 'Cotonou', indications: '' })
  const [deliveryPhone, setDeliveryPhone] = useState(user?.phone ?? '')
  const [zone, setZone] = useState<DeliveryZoneQuote | null>(null)
  const [zoneError, setZoneError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  // Code promo : saisie, remise validée par le serveur, erreur explicite.
  const [promoInput, setPromoInput] = useState('')
  const [promo, setPromo] = useState<PromoValidation | null>(null)
  const [promoError, setPromoError] = useState<string | null>(null)
  const [promoLoading, setPromoLoading] = useState(false)
  const set = (k: string, v: string) => setAddr((a) => ({ ...a, [k]: v }))

  // Une zone (et un nom) ne sont requis que si on se déplace chez le client.
  const needsZone = deliveryType !== 'RETRAIT_BOUTIQUE'

  // Revalide le code promo à chaque variation du sous-total (remise en % ou
  // montant minimum devenus faux sinon). Déclaré AVANT les retours anticipés.
  const promoCodeApplied = promo?.code
  useEffect(() => {
    if (!promoCodeApplied) return
    let cancelled = false
    promosService.validate(promoCodeApplied, total)
      .then(({ data }) => { if (!cancelled) setPromo(data) })
      .catch((err) => {
        if (cancelled) return
        setPromo(null)
        setPromoError(apiMessage(err) || "Ce code n'est plus applicable à votre panier.")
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

  // Un article devenu indisponible se traite AU PANIER, pas au paiement.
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

  // Aperçu des montants : le backend recalcule tout (source de vérité).
  const zoneFee = zone?.fee ?? 0
  const fee = !needsZone ? 0 : zoneFee + (deliveryType === 'INSTALLATION_SITE' ? INSTALLATION_SURCHARGE : 0)
  const discount = Math.min(promo?.discount ?? 0, total)
  const grand = Math.max(0, total + fee - discount)
  const deliveryLabel = DELIVERY_TYPES.find((d) => d[2] === deliveryType)![1]
  const itemCount = items.reduce((n, i) => n + i.quantity, 0)
  const firstImage = items.map((i) => i.product?.images?.[0] ?? i.service?.images?.[0]).find(Boolean)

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
      setPromo(null)
      setPromoError(apiMessage(err) || 'Code promo invalide.')
    } finally { setPromoLoading(false) }
  }
  const removePromo = () => { setPromo(null); setPromoInput(''); setPromoError(null) }

  // Étape Livraison → Paiement.
  const goToPayment = () => {
    let ok = true
    if (needsZone && !zone) { setZoneError('Veuillez sélectionner votre zone de livraison.'); ok = false }
    if (needsZone && !addr.fullName.trim()) { setNameError('Indiquez le nom de la personne à livrer.'); ok = false }
    if (!ok) return
    setZoneError(null); setNameError(null)
    setStep(1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const placeOrder = async (choice: PayChoice) => {
    if (needsZone && (!zone || !addr.fullName.trim())) { setStep(0); return }
    setLoading(true)
    setPayError(null)
    try {
      let current: User | null = user
      // Sans compte : on crée d'abord le compte invité (numéro de paiement +
      // nom de livraison s'il y en a un), puis la commande et le paiement
      // suivent le parcours normal. Le panier local n'est pas fusionné.
      if (anonymous) {
        const [first, ...rest] = addr.fullName.trim().split(/\s+/)
        try {
          const { data } = await authService.guest({
            phone: choice.phone,
            ...(needsZone && first ? { firstName: first, lastName: rest.join(' ') } : {}),
          })
          setAuth(data.user, data.tokens.accessToken, data.tokens.refreshToken, { mergeCart: false })
          current = data.user
        } catch (err) {
          const status = (err as { response?: { status?: number } })?.response?.status
          setPayError(status === 409
            ? 'Un compte existe déjà avec ce numéro : connectez-vous pour commander (votre panier est conservé).'
            : apiMessage(err) || 'Impossible d’enregistrer votre commande. Réessayez.')
          return
        }
      }

      const contactPhone = deliveryPhone.replace(/\s/g, '').length > 6 ? deliveryPhone.replace(/\s/g, '') : choice.phone
      const { data: order } = await ordersService.create({
        deliveryAddress: {
          ...addr,
          fullName: addr.fullName.trim() || `${current?.firstName ?? ''} ${current?.lastName ?? ''}`.trim(),
          quartier: zone?.name ?? '',
          phone: contactPhone,
        },
        deliveryType,
        deliveryZoneId: zone?._id,
        // Seulement identifiant + quantité : le backend re-résout nom / prix /
        // image depuis la base (anti-fraude).
        items: items.map((i) => ({
          product: i.product?._id, service: i.service?._id,
          quantity: i.quantity,
          ...(i.balloonSize ? { balloonSize: i.balloonSize } : {}),
          ...(i.balloonBreakdown ? { balloonBreakdown: i.balloonBreakdown } : {}),
        })),
        subtotal: total, deliveryFee: fee, total: grand,
        ...(promo ? { promoCode: promo.code } : {}),
      } as never)
      clear()

      // Compte sans numéro (créé via Google) : on retient celui du paiement.
      if (current && !current.phone && !current.isGuest) {
        api.patch<User>('/users/me', { phone: choice.phone }).then((r) => setUser(r.data)).catch(() => {})
      }

      const amount = order.total ?? grand
      if (choice.method.kind === 'cash' && !guestFlow) {
        // Espèces : trace CASH en attente ; l'admin confirmera l'encaissement.
        await paymentsService.initiateCash({ orderId: order._id, amount, type: 'COMMANDE' })
        toast.success('Commande enregistrée', 'À régler en espèces à la livraison.')
        navigate(`/compte/commandes/${order._id}`)
      } else {
        // La page de paiement envoie aussitôt la demande sur ce numéro.
        savePayPref({ orderId: order._id, phone: choice.phone, country: choice.country, kind: choice.method.kind, network: choice.method.network, label: choice.method.label })
        navigate(`/paiement/new?orderId=${order._id}&amount=${amount}`)
      }
    } catch (err) {
      setPayError(apiMessage(err) || 'Impossible de créer la commande.')
    } finally { setLoading(false) }
  }

  const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }
  const lines = [
    { label: 'Montant', value: fmt(total) },
    { label: 'Livraison', value: fee === 0 ? 'Gratuit' : fmt(fee) },
    ...(discount > 0 ? [{ label: `Code ${promo?.code}`, value: `−${fmt(discount)}`, green: true }] : []),
  ]

  const promoBlock = guestFlow ? (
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
        <input className="field" style={{ flex: 1, minWidth: 0, textTransform: 'uppercase' }} spellCheck={false} autoCapitalize="characters"
          placeholder="Ex : BIENVENUE10" value={promoInput}
          onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(null) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo() } }} />
        <button type="button" onClick={applyPromo} disabled={promoLoading || !promoInput.trim()} className="btn btn-ghost" style={{ flexShrink: 0 }}>
          {promoLoading ? '…' : 'Appliquer'}
        </button>
      </div>
      {promoError && <div style={{ fontSize: 12.5, color: 'var(--coral-deep)', marginTop: 8 }}>{promoError}</div>}
    </>
  )

  // Étape Paiement : la carte de paiement seule, centrée (le récap est dedans).
  const narrow = step === 1

  return (
    <div style={{ maxWidth: narrow ? 620 : 1180, margin: '0 auto', padding: '40px 56px 64px' }} className="lun-co">
      {/* Progression */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 32, flexWrap: 'wrap' }}>
        {STEPS.map((s, i) => (
          <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button type="button" onClick={() => i < step && setStep(i)} disabled={i >= step}
              style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, cursor: i < step ? 'pointer' : 'default', font: 'inherit' }}>
              <span style={{ width: 30, height: 30, borderRadius: '50%', background: i <= step ? 'var(--coral)' : 'var(--line)', color: i <= step ? '#fff' : 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>
                {i < step ? <Icon name="check" size={15} color="#fff" /> : i + 1}
              </span>
              <span style={{ fontSize: 14, fontWeight: i === step ? 700 : 500, color: i <= step ? 'var(--ink)' : 'var(--muted)' }}>{s}</span>
            </button>
            {i < STEPS.length - 1 && <div style={{ width: 50, height: 2, background: i < step ? 'var(--coral)' : 'var(--line)' }} />}
          </div>
        ))}
      </div>

      <div className="lun-co-grid" style={{ display: 'flex', gap: 40, alignItems: 'flex-start' }}>
        <div style={{ flex: 1.35, minWidth: 0 }}>
          {step === 0 && (
            <>
              {anonymous && (
                <div className="card lun-co-fast" style={{ padding: '18px 20px', border: '1px solid var(--line-2)', marginBottom: 28 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>Pas besoin de créer un compte</div>
                    <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2, lineHeight: 1.5 }}>
                      Choisissez la livraison puis payez avec votre numéro. Ou gagnez du temps avec Google. <Link to="/connexion?next=%2Fcommande" style={{ color: 'var(--coral-deep)', fontWeight: 600 }}>Déjà client ? Se connecter</Link>
                    </div>
                  </div>
                  <div className="lun-co-google"><GoogleButton /></div>
                </div>
              )}

              <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Mode de livraison</h2>
              <div className="lun-co-modes" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, marginBottom: 32 }}>
                {DELIVERY_TYPES.map(([ic, t, val, p]) => {
                  const on = deliveryType === val
                  return (
                    <button key={val} type="button" onClick={() => { setDeliveryType(val); setZoneError(null); setNameError(null) }} style={{ textAlign: 'left', border: `1.5px solid ${on ? 'var(--coral)' : 'var(--line)'}`, borderRadius: 'var(--r-md)', padding: '18px 16px', background: on ? 'var(--coral-soft)' : 'var(--paper)', cursor: 'pointer' }}>
                      <Icon name={ic} size={22} color={on ? 'var(--coral)' : 'var(--ink)'} />
                      <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 10 }}>{t}</div>
                      <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>{p}</div>
                    </button>
                  )
                })}
              </div>

              {needsZone ? (
                <>
                  <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Adresse de livraison</h2>
                  <div className="lun-co-ident" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                    <div>
                      <label style={lbl} htmlFor="co-name">Nom de la personne à livrer</label>
                      <input id="co-name" className="field" spellCheck={false} autoComplete="name" value={addr.fullName}
                        onChange={(e) => { set('fullName', e.target.value); setNameError(null) }} placeholder="Ex : Awa Dossou" />
                      {nameError && <p role="alert" style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--coral-deep)' }}>{nameError}</p>}
                    </div>
                    <div>
                      <label style={lbl}>Téléphone sur place <span style={{ fontWeight: 400 }}>(facultatif)</span></label>
                      <PhoneInput value={deliveryPhone} onChange={setDeliveryPhone} />
                    </div>
                  </div>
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
              ) : (
                <div className="card" style={{ padding: 18, border: '1px solid var(--line-2)', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <Icon name="pin" size={18} color="var(--coral)" />
                  <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--muted)' }}>
                    <strong style={{ color: 'var(--ink)' }}>Retrait à la boutique de Vèdoko, Cotonou.</strong><br />
                    Présentez votre numéro de commande. Nous vous appelons dès qu'elle est prête.
                  </div>
                </div>
              )}
              <button type="button" onClick={goToPayment} className="btn btn-primary btn-lg" style={{ marginTop: 24, width: '100%' }}>Continuer vers le paiement</button>
            </>
          )}

          {step === 1 && (
            <>
              <button type="button" onClick={() => setStep(0)} className="lun-co-back">
                <Icon name="chevl" size={16} color="var(--muted)" /> Modifier la livraison
              </button>
              {!guestFlow && (
                <div className="card" style={{ padding: '16px 18px', border: '1px solid var(--line-2)', marginBottom: 16 }}>{promoBlock}</div>
              )}
              <PaymentForm
                title="Commande LUNARIA"
                subtitle={`${itemCount} article${itemCount > 1 ? 's' : ''} · ${deliveryLabel}${needsZone && zone ? ` · ${zone.name}` : ''}`}
                thumb={firstImage}
                lines={lines}
                total={grand}
                allowCash={!guestFlow}
                initialPhone={user?.phone}
                loading={loading}
                error={payError}
                onPay={placeOrder}
              >
                {guestFlow && (
                  <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', margin: '10px 0 0', lineHeight: 1.5 }}>
                    Paiement en espèces et codes promo : <Link to="/connexion?next=%2Fcommande" style={{ color: 'var(--coral-deep)', fontWeight: 600 }}>se connecter</Link>
                  </p>
                )}
              </PaymentForm>
            </>
          )}
        </div>

        {/* Récap (étape Livraison ; au Paiement, il est dans la carte) */}
        {!narrow && (
        <div style={{ flex: 1, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 'var(--r-lg)', padding: 26, boxShadow: 'var(--sh-sm)' }} className="lun-co-recap">
          <h3 className="serif" style={{ fontSize: 22, fontWeight: 600, margin: '0 0 16px' }}>Votre commande</h3>
          {items.map((i) => (
            <div key={i._id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, marginBottom: 10 }}>
              <span style={{ color: 'var(--muted)' }}>{(i.product?.name ?? i.service?.name)} ×{i.quantity}</span>
              <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{fmt(i.price * i.quantity)}</span>
            </div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 10, color: 'var(--muted)' }}>
            <span>Livraison</span><span>{fee === 0 ? 'Gratuit' : fmt(fee)}</span>
          </div>

          {/* ─── Code promo (comptes uniquement : un usage par compte) ─── */}
          <div style={{ borderTop: '1px solid var(--line-2)', marginTop: 14, paddingTop: 14 }}>
            {promoBlock}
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
        )}
      </div>

      <style>{`
        .lun-co-fast { display: flex; align-items: center; gap: 18px; }
        .lun-co-google { flex-shrink: 0; width: 250px; }
        .lun-co-back { display: inline-flex; align-items: center; gap: 6px; background: none; border: none; padding: 0; margin: 0 0 14px; cursor: pointer; font: inherit; font-size: 13.5px; font-weight: 600; color: var(--muted); }
        .lun-co-back:hover { color: var(--ink); }
        @media (max-width: 900px) {
          .lun-co { padding: 28px 16px !important; }
          /* En colonne, les 2 blocs à 100 % et rétrécissables (sinon débordement). */
          .lun-co-grid { flex-direction: column !important; gap: 24px !important; }
          .lun-co-grid > * { width: 100% !important; min-width: 0 !important; max-width: 100% !important; }
          /* Le récap passe au-dessus à l'étape Livraison, en dessous au Paiement. */
          .lun-co-recap { order: ${step === 0 ? -1 : 1}; }
          .lun-co-modes { grid-template-columns: 1fr !important; }
          .lun-co-ident { grid-template-columns: 1fr !important; }
          .lun-co-fast { flex-direction: column; align-items: stretch; }
          .lun-co-google { width: 100%; }
        }`}</style>
    </div>
  )
}
