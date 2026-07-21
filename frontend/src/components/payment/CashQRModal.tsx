import { useEffect } from 'react'
import Icon from '@/components/ui/Icon'
import QRCode from '@/components/ui/QRCode'

const fmt = (n: number) => n.toLocaleString('fr-FR') + ' F'

/**
 * Modale « Paiement en espèces » : présente le QR code que l'admin scanne en
 * boutique pour confirmer l'encaissement. Le QR encode l'URL d'encaissement
 * admin (/admin/encaisser/<token>). Tant que ce n'est pas scanné/confirmé, la
 * commande n'est pas livrée / l'événement pas terminé.
 */
export default function CashQRModal({
  open,
  token,
  amount,
  onClose,
}: {
  open: boolean
  token: string
  amount: number
  onClose: () => void
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  // URL absolue vers la page d'encaissement admin (scannée par l'appareil photo).
  const confirmUrl = `${window.location.origin}/admin/encaisser/${token}`

  return (
    <div role="dialog" aria-modal="true" aria-label="Paiement en espèces"
      style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(43,20,36,.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ background: 'var(--paper)', borderRadius: 18, boxShadow: 'var(--sh-lg)', width: '100%', maxWidth: 420, padding: '26px 26px 22px', textAlign: 'center', animation: 'lunPop .18s ease-out' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span className="eyebrow" style={{ margin: 0 }}>Paiement en espèces</span>
          <button onClick={onClose} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}><Icon name="close" size={18} color="var(--muted)" /></button>
        </div>

        <div className="display" style={{ fontSize: 40, margin: '6px 0 2px' }}>{fmt(amount)}</div>
        <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '4px 0 18px', lineHeight: 1.5 }}>
          Présentez ce code à notre équipe en boutique. Une fois scanné et l'espèce encaissée, votre paiement sera confirmé.
        </p>

        <div style={{ display: 'flex', justifyContent: 'center', padding: 14, background: '#fff', borderRadius: 14, border: '1px solid var(--line-2)', width: 'fit-content', margin: '0 auto' }}>
          <QRCode value={confirmUrl} size={210} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 16, fontSize: 12, color: 'var(--muted)' }}>
          <Icon name="shield" size={15} color="var(--gold)" /> Code unique et sécurisé
        </div>

        <button type="button" onClick={onClose} className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 18 }}>
          J'ai compris
        </button>
      </div>
      <style>{`@keyframes lunPop { from { opacity: 0; transform: translateY(8px) scale(.98) } to { opacity: 1; transform: none } }`}</style>
    </div>
  )
}
