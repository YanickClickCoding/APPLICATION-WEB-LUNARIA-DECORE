import { useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Order, DecorationPlanning } from '@/types'
import { CONTACT } from '@/utils/contact'
import { useToastStore } from '@/stores/useToastStore'

/**
 * Reçu SOBRE en noir & blanc (logo texte LUNARIA), imprimable en PDF via la boîte
 * d'impression du navigateur (« Enregistrer en PDF ») et partageable via le
 * partage natif du téléphone. Un seul composant pour les deux flux :
 *   - commande  → passer `order`
 *   - événement → passer `planning`
 */
const fmt = (n?: number) => (Number(n ?? 0)).toLocaleString('fr-FR') + ' F'
const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'

interface Props {
  order?: Order
  planning?: DecorationPlanning
  onClose: () => void
}

export default function Receipt({ order, planning, onClose }: Props) {
  const sheetRef = useRef<HTMLDivElement>(null)

  const number = order?.orderNumber ?? planning?.planningNumber ?? ''
  const client = order?.client ?? planning?.client
  const title = order ? 'Reçu de commande' : 'Reçu de prestation'

  // Impression → l'utilisateur choisit « Enregistrer en PDF » dans la boîte
  // d'impression. On imprime UNIQUEMENT la feuille du reçu (voir @media print).
  const handlePrint = () => window.print()

  // Partage natif (mobile) : partage le texte + le lien de la page. Repli sur la
  // copie du récapitulatif si l'API de partage n'est pas disponible (desktop).
  const handleShare = async () => {
    const lines = order
      ? [
          `${title} · LUNARIA`,
          `N° ${number}`,
          `Total : ${fmt(order.total)}`,
        ]
      : [
          `${title} · LUNARIA`,
          `N° ${number}`,
          `Événement : ${planning?.eventType ?? ''}`,
          planning?.quote ? `Montant : ${fmt(planning.quote.amount)}` : '',
        ]
    const text = lines.filter(Boolean).join('\n')
    try {
      if (navigator.share) {
        await navigator.share({ title: `${title} ${number}`, text })
      } else {
        // Pas de dialogue natif (convention projet) : on passe par le toast.
        await navigator.clipboard.writeText(text)
        useToastStore.getState().success('Copié', 'Récapitulatif copié dans le presse-papiers.')
      }
    } catch {
      /* partage annulé : rien à faire */
    }
  }

  const rowStyle: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 16, padding: '4px 0', fontSize: 13.5 }

  // Rendu dans un PORTAIL sur <body> : le reçu devient frère de #root, ce qui
  // permet à l'impression de masquer toute l'application d'un seul sélecteur
  // (cf. @media print dans index.css). Sans ça, le reçu restait imbriqué dans la
  // page et héritait de sa hauteur → feuille quasi vide, reçu rejeté en bas.
  return createPortal(
    <div
      className="lun-receipt-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(20,10,16,.55)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20, overflowY: 'auto' }}
    >
      {/* Format TICKET : bande verticale étroite (≈ ticket de caisse), pas une
          pleine largeur A4. */}
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 380, margin: 'auto 0' }}>
        {/* La feuille imprimable */}
        <div ref={sheetRef} className="lun-receipt-sheet" style={{ background: '#fff', color: '#111', borderRadius: 8, padding: '26px 24px 22px', fontFamily: 'var(--sans)' }}>
          {/* En-tête : logo texte + coordonnées */}
          <div className="lun-receipt-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, borderBottom: '2px solid #111', paddingBottom: 16 }}>
            <div>
              <div style={{ fontFamily: 'var(--display, serif)', fontSize: 30, fontWeight: 800, letterSpacing: '1px', color: '#000' }}>LUNARIA</div>
              <div style={{ fontSize: 11, letterSpacing: '2px', textTransform: 'uppercase', color: '#444', marginTop: 2 }}>Décoration · Cotonou</div>
            </div>
            <div className="lun-receipt-contact" style={{ textAlign: 'right', fontSize: 11, color: '#444', lineHeight: 1.6 }}>
              <div>{CONTACT.address}</div>
              {CONTACT.phones.map((p) => <div key={p}>{p}</div>)}
              <div>lunariadeco.com</div>
            </div>
          </div>

          {/* Titre + méta */}
          <div className="lun-receipt-title-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '20px 0 4px' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#000' }}>{title}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#000' }}>N° {number}</div>
          </div>
          <div style={{ fontSize: 12, color: '#555', marginBottom: 20 }}>
            Émis le {fmtDate(new Date().toISOString())}
            {client ? ` · Client : ${client.firstName ?? ''} ${client.lastName ?? ''}` : ''}
          </div>

          {/* ── Corps : COMMANDE ── */}
          {order && (
            <>
              <div style={{ borderTop: '1px solid #ddd', borderBottom: '1px solid #ddd', padding: '8px 0', marginBottom: 12 }}>
                {order.items.map((it, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 13.5 }}>
                    <span style={{ flex: 1 }}>
                      {it.name}
                      <span style={{ color: '#777' }}> × {it.quantity}</span>
                      {it.balloonSize ? <span style={{ color: '#777' }}> · {it.balloonSize}</span> : ''}
                    </span>
                    <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{fmt(it.price * it.quantity)}</span>
                  </div>
                ))}
              </div>
              <div style={rowStyle}><span style={{ color: '#555' }}>Sous-total</span><span>{fmt(order.subtotal)}</span></div>
              <div style={rowStyle}><span style={{ color: '#555' }}>Livraison</span><span>{fmt(order.deliveryFee)}</span></div>
              {order.discount ? <div style={rowStyle}><span style={{ color: '#555' }}>Réduction</span><span>− {fmt(order.discount)}</span></div> : null}
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, borderTop: '2px solid #111', marginTop: 8, paddingTop: 10 }}>
                <span style={{ fontWeight: 800, fontSize: 15 }}>TOTAL</span>
                <span style={{ fontWeight: 800, fontSize: 18 }}>{fmt(order.total)}</span>
              </div>
              {order.deliveryAddress && (
                <div style={{ fontSize: 12, color: '#555', marginTop: 16 }}>
                  <strong style={{ color: '#111' }}>Livraison :</strong>{' '}
                  {order.deliveryType === 'RETRAIT_BOUTIQUE' ? 'Retrait en boutique'
                    : order.deliveryType === 'INSTALLATION_SITE' ? 'Installation sur site'
                    : `${order.deliveryAddress.quartier ?? ''}, ${order.deliveryAddress.ville ?? ''}`}
                </div>
              )}
            </>
          )}

          {/* ── Corps : PLANIFICATION ── */}
          {planning && (
            <>
              <div style={rowStyle}><span style={{ color: '#555' }}>Prestation</span><span style={{ fontWeight: 600 }}>{planning.service?.name ?? planning.eventType}</span></div>
              <div style={rowStyle}><span style={{ color: '#555' }}>Type d'événement</span><span>{planning.eventType}</span></div>
              <div style={rowStyle}><span style={{ color: '#555' }}>Date de l'événement</span><span>{fmtDate(planning.eventDate)}</span></div>
              {planning.eventLocation?.ville && (
                <div style={rowStyle}><span style={{ color: '#555' }}>Lieu</span><span>{planning.eventLocation.address ? `${planning.eventLocation.address}, ` : ''}{planning.eventLocation.ville}</span></div>
              )}
              <div style={{ borderTop: '1px solid #ddd', margin: '12px 0' }} />
              {planning.quote && (
                <>
                  <div style={rowStyle}><span style={{ color: '#555' }}>Montant du devis</span><span>{fmt(planning.quote.amount)}</span></div>
                  <div style={rowStyle}><span style={{ color: '#555' }}>Déjà réglé</span><span>{fmt(planning.paidAmount)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, borderTop: '2px solid #111', marginTop: 8, paddingTop: 10 }}>
                    <span style={{ fontWeight: 800, fontSize: 15 }}>TOTAL PRESTATION</span>
                    <span style={{ fontWeight: 800, fontSize: 18 }}>{fmt(planning.quote.amount)}</span>
                  </div>
                </>
              )}
            </>
          )}

          {/* Pied */}
          <div style={{ textAlign: 'center', fontSize: 11, color: '#777', marginTop: 26, borderTop: '1px solid #ddd', paddingTop: 14 }}>
            Merci de votre confiance — LUNARIA Décoration<br />
            Ce document tient lieu de reçu. Pour toute question : {CONTACT.phones[0]}
          </div>
        </div>

        {/* Barre d'actions (masquée à l'impression). Le reçu ne fait que 380px :
            les 3 boutons côte à côte débordaient → on les enroule. */}
        <div className="lun-receipt-actions" style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 16 }}>
          <button type="button" onClick={handlePrint} className="btn btn-primary">Télécharger / Imprimer (PDF)</button>
          <button type="button" onClick={handleShare} className="btn btn-glass">Partager</button>
          <button type="button" onClick={onClose} className="btn btn-ghost">Fermer</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
