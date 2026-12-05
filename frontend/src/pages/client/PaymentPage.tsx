import { useEffect, useRef, useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import Logo from '@/components/ui/Logo'
import Icon from '@/components/ui/Icon'
import PaymentMethods from '@/components/ui/PaymentMethods'
import { paymentsService } from '@/services/payments.service'
import { useAuthStore } from '@/stores/useAuthStore'
import { loadKkiapay, type KkiapaySuccessResponse } from '@/lib/kkiapay'
import GuestAccountCard from '@/components/account/GuestAccountCard'
import { readPayPref } from '@/lib/payPref'
import { parsePhoneNumberFromString } from 'libphonenumber-js'

/** +2290197000000 → « +229 01 97 00 00 00 ». */
const formatPhone = (e164: string) => parsePhoneNumberFromString(e164)?.formatInternational() ?? e164

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'
type UI = 'processing' | 'widget' | 'verifying' | 'success' | 'failed'

/**
 * KKiaPay affiche déjà son propre sélecteur d'indicatif (+229). Il faut donc
 * lui transmettre le numéro LOCAL sans préfixe, sinon on obtient « +229 +229… »
 * → « numéro invalide ». On retire l'indicatif Bénin et tout non-chiffre.
 */
function localPhone(raw?: string): string | undefined {
  if (!raw) return undefined
  let d = raw.replace(/\D/g, '') // ne garder que les chiffres
  if (d.startsWith('229')) d = d.slice(3) // enlève l'indicatif pays
  return d || undefined
}

export default function PaymentPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const orderId = params.get('orderId') ?? undefined
  const planningId = params.get('planningId') ?? undefined
  const amount = Number(params.get('amount') ?? 0)
  // Type de paiement : ACOMPTE/SOLDE pour un devis d'événement, COMMANDE sinon.
  const paymentType = (params.get('type') as 'COMMANDE' | 'ACOMPTE' | 'SOLDE') ?? (planningId ? 'ACOMPTE' : 'COMMANDE')
  const isPlanning = !!planningId
  // Choix faits dans le formulaire de paiement de la commande (s'il y en a).
  const pref = readPayPref(orderId)

  const [status, setStatus] = useState<UI>('processing')
  const [error, setError] = useState('')
  // paymentId du paiement créé côté serveur, pour la vérification finale.
  const paymentIdRef = useRef<string | null>(null)
  // Évite d'attacher plusieurs fois le listener de succès.
  const listenerSet = useRef(false)

  useEffect(() => {
    start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const start = async () => {
    setStatus('processing')
    setError('')
    try {
      // 1. Prépare le paiement côté serveur (trace EN_ATTENTE + clé publique)
      const { data: init } = await paymentsService.initiateKkiapay({
        orderId,
        planningId,
        amount,
        type: paymentType,
      })
      paymentIdRef.current = init.paymentId

      // 2. Charge le widget et attache le listener de succès (une seule fois)
      await loadKkiapay()
      if (!listenerSet.current) {
        listenerSet.current = true
        window.addSuccessListener?.(onWidgetSuccess)
      }

      // 3. Ouvre le widget KKiaPay, pré-rempli avec les choix du formulaire
      //    de paiement (numéro + Mobile Money ou carte) : il ne reste qu'à
      //    confirmer. Le widget affiche son propre indicatif (+229 par défaut) :
      //    on ne lui passe le numéro local que pour un numéro béninois.
      setStatus('widget')
      const phone = pref ? (pref.country === 'BJ' ? localPhone(pref.phone) : undefined) : localPhone(user?.phone)
      window.openKkiapayWidget?.({
        amount: init.amount,
        key: init.publicKey,
        sandbox: init.sandbox,
        position: 'center',
        theme: '#ef6a4f',
        phone,
        ...(pref && pref.kind !== 'cash' ? { paymentmethod: pref.kind } : {}),
        name: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim() || undefined,
        email: user?.email,
        data: init.paymentId,
      })
    } catch {
      setStatus('failed')
      setError("Impossible d'initier le paiement.")
    }
  }

  const onWidgetSuccess = async (res: KkiapaySuccessResponse) => {
    const paymentId = paymentIdRef.current
    if (!paymentId || !res?.transactionId) {
      setStatus('failed')
      setError('Transaction incomplète.')
      return
    }
    // 4. Vérification serveur : seul le backend décide du succès réel
    setStatus('verifying')
    try {
      await paymentsService.verifyKkiapay(paymentId, res.transactionId)
      setStatus('success')
    } catch {
      setStatus('failed')
      setError('Le paiement n\'a pas pu être confirmé. Si vous avez été débité, contactez-nous.')
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--surface-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, overflowY: 'auto' }}>
      <div style={{ position: 'absolute', top: -100, left: -60, width: 460, height: 460, borderRadius: '50%', background: 'radial-gradient(circle, rgba(239,168,56,.18), transparent 62%)', pointerEvents: 'none' }} />

      <div style={{ width: 480, maxWidth: '100%', background: 'var(--paper)', borderRadius: 'var(--r-lg)', padding: 38, boxShadow: 'var(--sh-lg)', position: 'relative', margin: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Logo size={20} />
          <button onClick={() => navigate(isPlanning ? `/compte/planification/${planningId}` : '/compte/commandes')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}><Icon name="close" size={18} color="var(--muted)" /></button>
        </div>

        <div className="eyebrow" style={{ marginTop: 26 }}>Paiement sécurisé</div>
        <div className="display" style={{ fontSize: 52, margin: '8px 0 4px' }}>{fmt(amount)}</div>
        <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{pref ? `${pref.label} · ${formatPhone(pref.phone)}` : 'Mobile Money'}</div>

        <div style={{ marginTop: 30, minHeight: 160 }}>
          {status === 'processing' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ width: 40, height: 40, border: '3px solid var(--line)', borderTopColor: 'var(--coral)', borderRadius: '50%', margin: '0 auto', animation: 'lun-spin .7s linear infinite' }} />
              <p style={{ color: 'var(--muted)', marginTop: 16 }}>Préparation du paiement…</p>
            </div>
          )}
          {status === 'widget' && (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}>
                <Icon name="card" size={26} color="var(--coral)" />
              </div>
              <p style={{ fontWeight: 700, marginTop: 16 }}>Finalisez dans la fenêtre de paiement</p>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 4 }}>
                {pref?.kind === 'momo'
                  ? `Validez, puis confirmez le paiement ${pref.label} sur votre téléphone.`
                  : pref?.kind === 'card'
                    ? 'Saisissez votre carte Visa ou Mastercard dans la fenêtre sécurisée.'
                    : 'Choisissez MTN MoMo, Moov Money ou Celtiis Cash, puis validez.'}
              </p>
              <button onClick={start} className="btn btn-ghost" style={{ marginTop: 18 }}>Rouvrir la fenêtre</button>
            </div>
          )}
          {status === 'verifying' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ width: 40, height: 40, border: '3px solid var(--line)', borderTopColor: 'var(--coral)', borderRadius: '50%', margin: '0 auto', animation: 'lun-spin .7s linear infinite' }} />
              <p style={{ color: 'var(--muted)', marginTop: 16 }}>Confirmation du paiement…</p>
            </div>
          )}
          {status === 'success' && (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(62,196,122,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}>
                <Icon name="check" size={30} color="#3ec47a" />
              </div>
              <p style={{ fontWeight: 700, fontSize: 18, marginTop: 16, color: '#2ea862' }}>Paiement confirmé !</p>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 4 }}>{isPlanning ? 'Votre événement est confirmé, la date est réservée.' : 'Votre commande est en cours de traitement.'}</p>
              {isPlanning ? (
                <Link to={`/compte/planification/${planningId}`} className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 20 }}>Voir mon événement</Link>
              ) : (
                <Link to="/compte/commandes" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 20 }}>Voir mes commandes</Link>
              )}
              {/* Commande sans compte : le moment idéal pour le finaliser. */}
              <GuestAccountCard compact style={{ marginTop: 20 }} />
            </div>
          )}
          {status === 'failed' && (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}>
                <Icon name="close" size={28} color="var(--coral)" />
              </div>
              <p style={{ fontWeight: 700, marginTop: 16, color: 'var(--coral-deep)' }}>Paiement échoué</p>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 4 }}>{error}</p>
              <div style={{ display: 'flex', gap: 12, marginTop: 20 }}>
                <button onClick={start} className="btn btn-primary" style={{ flex: 1 }}>Réessayer</button>
                <Link to="/commande" className="btn btn-ghost" style={{ flex: 1 }}>Changer</Link>
              </div>
            </div>
          )}
        </div>

        {/* Logos officiels des moyens acceptés, sans légende (le contexte suffit). */}
        <div style={{ marginTop: 20 }}>
          <PaymentMethods label="" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, fontSize: 12, color: 'var(--muted)' }}>
          <Icon name="shield" size={15} color="var(--gold)" /> Transaction sécurisée
        </div>
      </div>
      <style>{`@keyframes lun-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
