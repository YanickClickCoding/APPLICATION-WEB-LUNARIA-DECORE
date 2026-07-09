import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import PhoneInput from '@/components/ui/PhoneInput'
import DeliveryZonePicker from '@/components/checkout/DeliveryZonePicker'
import { useCartStore } from '@/stores/useCartStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { useToastStore } from '@/stores/useToastStore'
import { ordersService } from '@/services/orders.service'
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
  const { user } = useAuthStore()
  const toast = useToastStore()
  const navigate = useNavigate()

  const [step, setStep] = useState(0)
  const [deliveryType, setDeliveryType] = useState('DOMICILE')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [addr, setAddr] = useState({ fullName: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim(), ville: 'Cotonou', indications: '' })
  const [zone, setZone] = useState<DeliveryZoneQuote | null>(null)
  const [zoneError, setZoneError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const set = (k: string, v: string) => setAddr((a) => ({ ...a, [k]: v }))

  // Une zone n'est requise que si on se déplace chez le client.
  const needsZone = deliveryType !== 'RETRAIT_BOUTIQUE'

  if (items.length === 0) {
    return (
      <div style={{ maxWidth: 700, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
        <Icon name="cart" size={48} color="var(--line)" />
        <p style={{ color: 'var(--muted)', margin: '16px 0' }}>Votre panier est vide</p>
        <button onClick={() => navigate('/catalogue')} className="btn btn-primary">Aller au catalogue</button>
      </div>
    )
  }

  // Frais = 0 pour un retrait ; sinon frais de la zone (+ supplément si
  // installation). Le backend recalcule ce montant, ceci n'est qu'un aperçu.
  const zoneFee = zone?.fee ?? 0
  const fee = !needsZone ? 0 : zoneFee + (deliveryType === 'INSTALLATION_SITE' ? INSTALLATION_SURCHARGE : 0)
  const grand = total + fee

  // Étape 0 → 1 : bloque si une zone est requise mais non choisie.
  const goToPayment = () => {
    if (needsZone && !zone) {
      setZoneError('Veuillez sélectionner votre zone de livraison.')
      return
    }
    setZoneError(null)
    setStep(1)
  }

  const placeOrder = async () => {
    if (needsZone && !zone) {
      setStep(0)
      setZoneError('Veuillez sélectionner votre zone de livraison.')
      return
    }
    setLoading(true)
    try {
      const { data: order } = await ordersService.create({
        deliveryAddress: { ...addr, quartier: zone?.name ?? '', phone },
        deliveryType,
        deliveryZoneId: zone?._id,
        items: items.map((i) => ({
          product: i.product?._id, service: i.service?._id,
          name: i.product?.name ?? i.service?.name ?? '', price: i.price, quantity: i.quantity,
          image: i.product?.images?.[0] ?? i.service?.images?.[0],
        })),
        subtotal: total, deliveryFee: fee, total: grand,
      } as never)
      clear()
      // On repart du montant renvoyé par le backend (source de vérité).
      const amount = order.total ?? grand
      navigate(`/paiement/new?orderId=${order._id}&amount=${amount}`)
    } catch {
      toast.error('Erreur', 'Impossible de créer la commande.')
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
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                    <div><label style={lbl}>Nom complet</label><input className="field" spellCheck={false} autoComplete="name" value={addr.fullName} onChange={(e) => set('fullName', e.target.value)} /></div>
                    <div><label style={lbl}>Téléphone</label><PhoneInput value={phone} onChange={setPhone} /></div>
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
              )}
              <button onClick={goToPayment} className="btn btn-primary btn-lg" style={{ marginTop: 24 }}>Continuer vers le paiement</button>
            </>
          )}

          {step === 1 && (
            <>
              <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Moyen de paiement</h2>
              <div className="card" style={{ padding: 22, display: 'flex', gap: 16, alignItems: 'flex-start' }}>
                <div style={{ width: 46, height: 46, borderRadius: 12, background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon name="shield" size={22} color="var(--coral)" />
                </div>
                <div>
                  <div style={{ fontSize: 15.5, fontWeight: 700 }}>Paiement sécurisé via KKiaPay</div>
                  <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 6, lineHeight: 1.5 }}>
                    À l'étape suivante, une fenêtre sécurisée s'ouvrira. Vous pourrez payer avec
                    <strong> MTN MoMo</strong>, <strong>Moov Money</strong>, <strong>Celtiis</strong> ou par <strong>carte bancaire</strong>.
                  </p>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                    {['MTN MoMo', 'Moov Money', 'Carte Visa/Mastercard'].map((m) => (
                      <span key={m} style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', border: '1px solid var(--line)', borderRadius: 999, padding: '4px 10px' }}>{m}</span>
                    ))}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: 20 }}>
                <label style={lbl}>Téléphone de contact</label>
                <PhoneInput value={phone} onChange={setPhone} />
              </div>
              <div style={{ display: 'flex', gap: 12, marginTop: 28 }}>
                <button onClick={() => setStep(0)} className="btn btn-ghost btn-lg">Retour</button>
                <button onClick={() => setStep(2)} className="btn btn-primary btn-lg" style={{ flex: 1 }}>Vérifier ma commande</button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="serif" style={{ fontSize: 28, fontWeight: 600, margin: '0 0 18px' }}>Récapitulatif</h2>
              <div className="card" style={{ padding: 24 }}>
                {addr.fullName && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 12 }}>
                    <span style={{ color: 'var(--muted)' }}>Nom</span>
                    <span style={{ fontWeight: 600 }}>{addr.fullName}</span>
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
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                  <span style={{ color: 'var(--muted)' }}>Paiement</span>
                  <span style={{ fontWeight: 600 }}>KKiaPay · MoMo / carte</span>
                </div>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 12, lineHeight: 1.5 }}>
                En cliquant sur « Payer », une fenêtre sécurisée s'ouvrira pour régler votre commande. Elle reste <strong>en attente</strong> tant que le paiement n'est pas confirmé.
              </p>
              <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
                <button onClick={() => setStep(1)} className="btn btn-ghost btn-lg">Retour</button>
                <button onClick={placeOrder} disabled={loading} className="btn btn-primary btn-lg" style={{ flex: 1 }}>
                  {loading ? 'Création…' : `Payer ${fmt(grand)}`}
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
          <hr className="divider" style={{ margin: '14px 0' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontWeight: 700 }}>Total</span><span className="display" style={{ fontSize: 30 }}>{fmt(grand)}</span>
          </div>
        </div>
      </div>

      <style>{`@media (max-width: 900px) { .lun-co { padding: 32px 20px !important; } .lun-co-grid { flex-direction: column !important; } .lun-co-modes { grid-template-columns: 1fr !important; } .lun-co-recap { width: 100%; } }`}</style>
    </div>
  )
}
