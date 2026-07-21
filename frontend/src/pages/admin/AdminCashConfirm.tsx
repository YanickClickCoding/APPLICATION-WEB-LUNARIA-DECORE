import { useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import { paymentsService } from '@/services/payments.service'
import { useToastStore } from '@/stores/useToastStore'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'
const TYPE_LABEL: Record<string, string> = { COMMANDE: 'Total', ACOMPTE: 'Acompte', SOLDE: 'Solde' }

/**
 * Page ouverte quand l'admin scanne le QR de paiement espèces d'un client
 * (URL /admin/encaisser/<token>). Affiche le montant + le client, puis un
 * bouton unique pour confirmer l'encaissement. Réservée aux admins (route
 * protégée) : un client qui scannerait son propre QR n'y a pas accès.
 */
export default function AdminCashConfirm() {
  const { token } = useParams<{ token: string }>()
  const toast = useToastStore()
  const [done, setDone] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['cash-token', token],
    queryFn: () => paymentsService.cashByToken(token!).then((r) => r.data),
    enabled: !!token,
    retry: false,
  })

  const confirm = async () => {
    if (!token) return
    setConfirming(true)
    try {
      const { data: res } = await paymentsService.confirmCashByToken(token)
      setDone(true)
      toast.success(res.alreadyConfirmed ? 'Déjà encaissé' : 'Encaissement confirmé', 'Le paiement est validé.')
      refetch()
    } catch (e) {
      const msg = (e as { response?: { data?: { message?: string } } })?.response?.data?.message
      toast.error('Erreur', msg || 'Confirmation impossible.')
    } finally { setConfirming(false) }
  }

  const wrap: React.CSSProperties = { minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }
  const card: React.CSSProperties = { background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 18, boxShadow: 'var(--sh-md)', width: '100%', maxWidth: 440, padding: '28px 26px', textAlign: 'center' }

  if (isLoading) return <div style={wrap}><div style={card}><p style={{ color: 'var(--muted)' }}>Chargement…</p></div></div>

  if (error || !data) return (
    <div style={wrap}><div style={card}>
      <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
        <Icon name="close" size={26} color="var(--coral-deep)" />
      </div>
      <h1 style={{ fontSize: 20, fontWeight: 800 }}>QR invalide</h1>
      <p style={{ color: 'var(--muted)', marginTop: 8 }}>Ce code de paiement n'existe pas ou a expiré.</p>
      <Link to="/admin/paiements" className="btn btn-ghost" style={{ marginTop: 18 }}>Aller aux paiements</Link>
    </div></div>
  )

  const confirmed = data.alreadyConfirmed || done
  const who = data.client ? `${data.client.firstName ?? ''} ${data.client.lastName ?? ''}`.trim() : '—'
  const ref = data.order?.orderNumber ? `Commande ${data.order.orderNumber}` : data.planning?.planningNumber ? `Événement ${data.planning.planningNumber}` : '—'

  return (
    <div style={wrap}><div style={card}>
      <div style={{ width: 52, height: 52, borderRadius: '50%', background: confirmed ? 'rgba(62,196,122,.15)' : 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
        <Icon name={confirmed ? 'check' : 'card'} size={26} color={confirmed ? '#3ec47a' : 'var(--coral-deep)'} />
      </div>
      <div className="eyebrow">Paiement en espèces</div>
      <div className="display" style={{ fontSize: 46, margin: '6px 0 2px' }}>{fmt(data.amount)}</div>
      <div style={{ fontSize: 13, color: 'var(--muted)' }}>{TYPE_LABEL[data.type] ?? data.type} · {ref}</div>

      <div style={{ textAlign: 'left', background: 'var(--ivory-2)', borderRadius: 12, padding: '12px 16px', margin: '18px 0', fontSize: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span style={{ color: 'var(--muted)' }}>Client</span><strong>{who}</strong></div>
        {data.client?.phone && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--muted)' }}>Téléphone</span><strong>{data.client.phone}</strong></div>}
      </div>

      {confirmed ? (
        <>
          <p style={{ color: '#2ea862', fontWeight: 700 }}>Encaissement confirmé ✓</p>
          <Link to="/admin/paiements" className="btn btn-ghost btn-lg" style={{ width: '100%', marginTop: 16 }}>Retour aux paiements</Link>
        </>
      ) : (
        <button type="button" onClick={confirm} disabled={confirming} className="btn btn-primary btn-lg" style={{ width: '100%' }}>
          {confirming ? 'Confirmation…' : `Confirmer l'encaissement de ${fmt(data.amount)}`}
        </button>
      )}
    </div></div>
  )
}
