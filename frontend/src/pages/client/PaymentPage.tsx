import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams, useNavigate, useParams, Link } from 'react-router-dom'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import Logo from '@/components/ui/Logo'
import Icon from '@/components/ui/Icon'
import PaymentMethods from '@/components/ui/PaymentMethods'
import PaymentForm, { type PayChoice } from '@/components/checkout/PaymentForm'
import GuestAccountCard from '@/components/account/GuestAccountCard'
import { paymentsService, type SaspayPayment } from '@/services/payments.service'
import { useAuthStore } from '@/stores/useAuthStore'
import { readPayPref } from '@/lib/payPref'

/**
 * Paiement Mobile Money (SasPay).
 *
 * 1. Le serveur envoie la demande de paiement sur le téléphone du client
 *    (montant recalculé côté serveur, jamais pris de l'URL).
 * 2. Le client la valide avec son code secret Mobile Money.
 * 3. La page interroge le serveur, qui relit le statut réel chez SasPay ;
 *    un webhook signé confirme aussi le paiement si la page est fermée.
 *
 * Adresses : /paiement/new?orderId=…|planningId=…&type=… (nouveau paiement),
 * puis /paiement/<id> (suivi, rechargeable, retour d'une page de paiement).
 */

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'
/** +2290197000000 → « +229 01 97 00 00 00 ». */
const formatPhone = (e164?: string) => (e164 ? parsePhoneNumberFromString(e164)?.formatInternational() ?? e164 : '')

const POLL_MS = 4000
/** Au-delà, on arrête d'interroger en boucle (le webhook prend le relais). */
const POLL_MAX_MS = 4 * 60_000
/** Délai avant de proposer « Renvoyer la demande ». */
const RESEND_AFTER_S = 30

type UI = 'form' | 'sending' | 'waiting' | 'success' | 'failed'

const apiMessage = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message
  return Array.isArray(m) ? m[0] : m
}

export default function PaymentPage() {
  const { paymentId: routeId = 'new' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()

  const orderId = params.get('orderId') ?? undefined
  const planningId = params.get('planningId') ?? undefined
  const queryAmount = Number(params.get('amount') ?? 0)
  const paymentType = (params.get('type') as 'COMMANDE' | 'ACOMPTE' | 'SOLDE' | null) ?? (planningId ? 'ACOMPTE' : 'COMMANDE')

  // Choix faits au checkout (opérateur + numéro) : la demande part aussitôt.
  const [pref] = useState(() => (routeId === 'new' ? readPayPref(orderId) : null))
  const [ui, setUi] = useState<UI>(routeId !== 'new' ? 'waiting' : pref?.network && pref.phone ? 'sending' : 'form')
  const [payment, setPayment] = useState<SaspayPayment | null>(null)
  const [error, setError] = useState('')
  const [elapsed, setElapsed] = useState(0) // secondes depuis l'envoi
  const [stalled, setStalled] = useState(false) // attente trop longue
  const pollStart = useRef(0)
  const timer = useRef<number | null>(null)
  const autoStarted = useRef(false)

  const amount = payment?.amount ?? queryAmount
  const isPlanning = !!(payment?.planning ?? planningId)
  const backTo = isPlanning
    ? `/compte/planification/${payment?.planning ?? planningId}`
    : payment?.order ?? orderId ? `/compte/commandes/${payment?.order ?? orderId}` : '/compte/commandes'

  const stopPolling = () => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
  }

  /** Applique l'état renvoyé par le serveur. */
  const apply = useCallback((p: SaspayPayment) => {
    setPayment(p)
    if (p.status === 'CONFIRME') { stopPolling(); setUi('success'); return true }
    if (p.status === 'ECHOUE') {
      stopPolling()
      setError(p.failReason || 'Le paiement a été refusé ou annulé sur le téléphone.')
      setUi('failed')
      return true
    }
    if (p.status === 'REMBOURSE') { stopPolling(); setError('Ce paiement a été remboursé.'); setUi('failed'); return true }
    return false
  }, [])

  /** Interroge le serveur jusqu'à un résultat définitif. */
  const poll = useCallback((id: string, firstDelay = 1500) => {
    stopPolling()
    pollStart.current = Date.now()
    const tick = async () => {
      try {
        const { data } = await paymentsService.saspayStatus(id)
        if (apply(data)) return
      } catch (err) {
        const status = (err as { response?: { status?: number } })?.response?.status
        if (status === 403 || status === 404) {
          setError(apiMessage(err) || 'Paiement introuvable.')
          setUi('failed')
          return
        }
        // Erreur réseau passagère : on continue d'interroger.
      }
      if (Date.now() - pollStart.current > POLL_MAX_MS) { setStalled(true); return }
      timer.current = window.setTimeout(tick, POLL_MS)
    }
    timer.current = window.setTimeout(tick, firstDelay)
  }, [apply])

  /** Envoie (ou renvoie) la demande de paiement sur le téléphone. */
  const send = useCallback(async (choice: { network: NonNullable<SaspayPayment['network']>; phone: string }) => {
    setUi('sending')
    setError('')
    try {
      const { data } = await paymentsService.initiateSaspay({
        orderId: payment?.order ?? orderId,
        planningId: payment?.planning ?? planningId,
        amount: queryAmount || undefined,
        type: payment?.type ?? paymentType,
        network: choice.network,
        phone: choice.phone,
      })
      setPayment(data)
      // L'adresse suit le paiement : un rechargement reprend le suivi.
      if (routeId !== data.paymentId) navigate(`/paiement/${data.paymentId}`, { replace: true })
      if (apply(data)) return
      // Réseau à redirection : page de paiement de l'opérateur.
      if (data.checkoutUrl) { window.location.assign(data.checkoutUrl); return }
      setElapsed(0)
      setStalled(false)
      setUi('waiting')
      poll(data.paymentId)
    } catch (err) {
      setError(apiMessage(err) || "La demande de paiement n'a pas pu être envoyée. Réessayez.")
      setUi('failed')
    }
  }, [apply, navigate, orderId, payment, paymentType, planningId, poll, queryAmount, routeId])

  // Démarrage : nouveau paiement (choix du checkout → envoi direct, sinon
  // formulaire) ou suivi d'un paiement existant.
  useEffect(() => {
    // Suivi d'un paiement existant : relancé à chaque montage, arrêté au
    // démontage (React peut monter deux fois : un garde « déjà démarré » ici
    // laissait le suivi arrêté par le nettoyage du premier montage).
    if (routeId !== 'new') {
      poll(routeId, 0)
      return () => stopPolling()
    }
    // Envoi automatique : UNE seule fois (sinon deux demandes sur le téléphone).
    if (autoStarted.current) return
    autoStarted.current = true
    if (pref?.network && pref.phone) {
      const { network, phone } = pref
      // Hors du corps de l'effet : l'envoi met à jour l'écran (sending → waiting).
      queueMicrotask(() => void send({ network, phone }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => stopPolling(), [])

  // Compteur pour « Renvoyer la demande ».
  useEffect(() => {
    if (ui !== 'waiting') return
    const t = window.setInterval(() => setElapsed((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [ui])

  const onForm = (choice: PayChoice) => {
    if (!choice.method.network) return
    void send({ network: choice.method.network, phone: choice.phone })
  }

  const resend = () => {
    if (payment?.network && payment.phone) void send({ network: payment.network, phone: payment.phone })
    else setUi('form')
  }

  const changeMethod = () => { stopPolling(); setError(''); setUi('form') }

  const spinner = (
    <div style={{ width: 40, height: 40, border: '3px solid var(--line)', borderTopColor: 'var(--coral)', borderRadius: '50%', margin: '0 auto', animation: 'lun-spin .7s linear infinite' }} />
  )

  // ── Formulaire (paiement repris depuis une commande ou un devis) ──
  if (ui === 'form') {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--surface-dark)', overflowY: 'auto', padding: '32px 16px' }}>
        <div style={{ maxWidth: 560, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
            <Logo size={20} />
            <button type="button" onClick={() => navigate(backTo)} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
              <Icon name="close" size={20} color="rgba(255,255,255,.75)" />
            </button>
          </div>
          <PaymentForm
            title={isPlanning ? (paymentType === 'SOLDE' ? 'Solde de votre événement' : 'Acompte de votre événement') : 'Votre commande'}
            subtitle={isPlanning ? 'Réservation de la date' : 'Paiement Mobile Money'}
            lines={[{ label: 'Montant', value: fmt(amount) }]}
            total={amount}
            initialPhone={payment?.phone ?? user?.phone}
            initialMethod={payment?.network?.split('_')[0]}
            error={error || null}
            onPay={onForm}
          />
        </div>
        <style>{`@keyframes lun-spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }

  const canResend = elapsed >= RESEND_AFTER_S || stalled

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--surface-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, overflowY: 'auto' }}>
      <div style={{ width: 480, maxWidth: '100%', background: 'var(--paper)', borderRadius: 'var(--r-lg)', padding: 'clamp(24px, 6vw, 38px)', boxShadow: 'var(--sh-lg)', position: 'relative', margin: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <Logo size={20} />
          <button type="button" onClick={() => { stopPolling(); navigate(backTo) }} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}>
            <Icon name="close" size={18} color="var(--muted)" />
          </button>
        </div>

        <div className="eyebrow" style={{ marginTop: 26 }}>Paiement Mobile Money</div>
        {amount > 0 && <div className="display" style={{ fontSize: 'clamp(38px, 10vw, 52px)', margin: '8px 0 4px' }}>{fmt(amount)}</div>}
        {payment?.networkLabel && (
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{payment.networkLabel} · {formatPhone(payment.phone)}</div>
        )}

        <div style={{ marginTop: 28, minHeight: 170 }} aria-live="polite">
          {ui === 'sending' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              {spinner}
              <p style={{ color: 'var(--muted)', marginTop: 16 }}>Envoi de la demande de paiement…</p>
            </div>
          )}

          {ui === 'waiting' && !payment && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              {spinner}
              <p style={{ color: 'var(--muted)', marginTop: 16 }}>Vérification du paiement…</p>
            </div>
          )}

          {ui === 'waiting' && payment && (
            <div style={{ textAlign: 'center', padding: '6px 0' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}>
                <Icon name="phone" size={26} color="var(--coral)" />
              </div>
              <p style={{ fontWeight: 700, marginTop: 16 }}>Validez le paiement sur votre téléphone</p>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 6, lineHeight: 1.55 }}>
                Une demande de {fmt(amount)}, plus les frais de transaction, a été envoyée au <b style={{ color: 'var(--ink)' }}>{formatPhone(payment?.phone)}</b>.
                Ouvrez-la et confirmez avec votre code secret {payment?.networkLabel ?? 'Mobile Money'}.
              </p>
              {!stalled ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 16, fontSize: 13, color: 'var(--muted)' }}>
                  <div style={{ width: 16, height: 16, border: '2px solid var(--line)', borderTopColor: 'var(--coral)', borderRadius: '50%', animation: 'lun-spin .7s linear infinite' }} />
                  En attente de votre confirmation…
                </div>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 14 }}>
                  Toujours aucune confirmation. Si vous avez validé, le paiement sera pris en compte automatiquement.
                </p>
              )}
              <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
                <button type="button" onClick={resend} disabled={!canResend} className="btn btn-ghost" style={{ flex: '1 1 180px' }}>
                  {canResend ? 'Renvoyer la demande' : `Renvoyer (${RESEND_AFTER_S - elapsed} s)`}
                </button>
                <button type="button" onClick={changeMethod} className="btn btn-ghost" style={{ flex: '1 1 180px' }}>
                  Changer de numéro
                </button>
              </div>
              {stalled && payment && (
                <button type="button" onClick={() => { setStalled(false); poll(payment.paymentId) }} className="btn btn-primary" style={{ width: '100%', marginTop: 10 }}>
                  J'ai validé, vérifier
                </button>
              )}
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 16, lineHeight: 1.5 }}>
                Rien ne s'affiche ? Vérifiez que le téléphone est allumé, a du réseau et un solde suffisant, puis renvoyez la demande.
              </p>
            </div>
          )}

          {ui === 'success' && (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(62,196,122,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}>
                <Icon name="check" size={30} color="#3ec47a" />
              </div>
              <p style={{ fontWeight: 700, fontSize: 18, marginTop: 16, color: '#2ea862' }}>Paiement confirmé</p>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 4 }}>{isPlanning ? 'Votre événement est confirmé, la date est réservée.' : 'Votre commande est en cours de traitement.'}</p>
              <Link to={backTo} className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 20 }}>
                {isPlanning ? 'Voir mon événement' : 'Voir ma commande'}
              </Link>
              {/* Commande sans compte : le moment idéal pour le finaliser. */}
              <GuestAccountCard compact style={{ marginTop: 20 }} />
            </div>
          )}

          {ui === 'failed' && (
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}>
                <Icon name="close" size={28} color="var(--coral)" />
              </div>
              <p style={{ fontWeight: 700, marginTop: 16, color: 'var(--coral-deep)' }}>Paiement non abouti</p>
              <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 4 }}>{error}</p>
              <div style={{ display: 'flex', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
                {payment?.network && payment.status !== 'REMBOURSE' && (
                  <button type="button" onClick={resend} className="btn btn-primary" style={{ flex: '1 1 160px' }}>Réessayer</button>
                )}
                {payment?.status !== 'REMBOURSE' && (
                  <button type="button" onClick={changeMethod} className="btn btn-ghost" style={{ flex: '1 1 160px' }}>Changer de numéro</button>
                )}
              </div>
            </div>
          )}
        </div>

        <div style={{ marginTop: 20 }}>
          <PaymentMethods label="" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, fontSize: 12, color: 'var(--muted)' }}>
          <Icon name="shield" size={15} color="var(--gold)" /> Paiement sécurisé par SasPay
        </div>
        {payment?.sandbox && (
          <p style={{ textAlign: 'center', fontSize: 11.5, color: 'var(--muted)', marginTop: 8 }}>Mode test : aucun argent réel n'est débité.</p>
        )}
      </div>
      <style>{`@keyframes lun-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
