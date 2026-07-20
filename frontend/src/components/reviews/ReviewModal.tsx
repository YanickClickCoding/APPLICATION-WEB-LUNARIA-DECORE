import { useEffect, useState } from 'react'
import Icon from '@/components/ui/Icon'
import { reviewsService } from '@/services/reviews.service'
import { useToastStore } from '@/stores/useToastStore'

/**
 * Modale « Donner mon avis ». Deux usages :
 * - commande livrée (`orderId`) → avis produit,
 * - événement terminé (`planningId`) → avis sur la prestation.
 * Étoiles + titre optionnel + commentaire. À la validation, crée l'avis
 * (vérifié côté serveur) puis prévient le parent (onDone) pour retirer le bouton.
 */
export default function ReviewModal({
  open,
  orderId,
  planningId,
  orderNumber,
  onClose,
  onDone,
}: {
  open: boolean
  orderId?: string
  planningId?: string
  orderNumber?: string
  onClose: () => void
  onDone: () => void
}) {
  const isPlanning = !!planningId
  const toast = useToastStore()
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [title, setTitle] = useState('')
  const [comment, setComment] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) { setRating(0); setHover(0); setTitle(''); setComment(''); setError(''); setLoading(false) }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const submit = async () => {
    if (rating < 1) { setError('Choisissez une note (1 à 5 étoiles).'); return }
    if (comment.trim().length < 3) { setError('Écrivez quelques mots sur votre expérience.'); return }
    setLoading(true); setError('')
    try {
      if (isPlanning) {
        await reviewsService.createForService({ planningId: planningId!, rating, title: title.trim() || undefined, comment: comment.trim() })
      } else {
        await reviewsService.create({ orderId: orderId!, rating, title: title.trim() || undefined, comment: comment.trim() })
      }
      toast.success('Merci pour votre avis !', 'Il sera publié après validation par notre équipe.')
      onDone()
      onClose()
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message
        ?? "Impossible d'enregistrer votre avis.")
    } finally { setLoading(false) }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Donner mon avis"
      style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(43,20,36,.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div
        style={{ background: 'var(--paper)', borderRadius: 18, boxShadow: 'var(--sh-lg)', width: '100%', maxWidth: 460, padding: '26px 26px 22px', animation: 'lunPop .18s ease-out' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
          <div style={{ width: 46, height: 46, borderRadius: '50%', background: 'var(--coral-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="star" size={22} color="var(--gold)" fill="var(--gold)" sw={0} />
          </div>
          <div>
            <h2 style={{ fontSize: 19, fontWeight: 800, color: 'var(--ink)', margin: 0 }}>
              {isPlanning ? 'Comment s’est passé votre événement ?' : 'Merci pour votre commande !'}
            </h2>
            {orderNumber && <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{isPlanning ? `Événement ${orderNumber} · terminé` : `Commande ${orderNumber} · livrée`}</div>}
          </div>
        </div>

        <p style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.55, margin: '4px 0 8px' }}>
          {isPlanning
            ? 'Votre événement est terminé. Partagez votre expérience avec notre prestation en quelques mots — votre avis compte beaucoup pour nous.'
            : 'Votre commande a bien été livrée. Nous espérons qu’elle vous a plu ! Partagez votre expérience en quelques mots — votre avis compte beaucoup pour nous.'}
        </p>

        {/* Étoiles cliquables */}
        <div style={{ display: 'flex', gap: 6, margin: '14px 0 6px' }}>
          {[1, 2, 3, 4, 5].map((i) => {
            const active = (hover || rating) >= i
            return (
              <button key={i} type="button" aria-label={`${i} étoile${i > 1 ? 's' : ''}`}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(0)} onClick={() => setRating(i)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, lineHeight: 0 }}>
                <Icon name="star" size={34} sw={0} fill={active ? 'var(--gold)' : 'var(--line)'} color="transparent" />
              </button>
            )
          })}
        </div>

        <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', display: 'block', margin: '14px 0 6px' }}>Titre (optionnel)</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="field" placeholder="Ex : Installation impeccable" />

        <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', display: 'block', margin: '14px 0 6px' }}>Votre avis</label>
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={600} rows={4} className="field" style={{ resize: 'vertical', minHeight: 90 }} placeholder="Partagez votre expérience avec LUNARIA…" />

        {error && <p role="alert" style={{ color: 'var(--coral)', fontSize: 13.5, marginTop: 10 }}>{error}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
          <button type="button" onClick={onClose}
            style={{ padding: '10px 20px', borderRadius: 'var(--r-pill)', cursor: 'pointer', border: '1.5px solid var(--line)', background: 'transparent', color: 'var(--ink)', fontWeight: 700, fontSize: 14 }}>
            Annuler
          </button>
          <button type="button" onClick={submit} disabled={loading}
            style={{ padding: '10px 22px', borderRadius: 'var(--r-pill)', cursor: 'pointer', border: 'none', background: 'var(--coral)', color: '#fff', fontWeight: 700, fontSize: 14, opacity: loading ? 0.7 : 1 }}>
            {loading ? 'Envoi…' : 'Publier mon avis'}
          </button>
        </div>
      </div>
      <style>{`@keyframes lunPop { from { opacity: 0; transform: translateY(8px) scale(.98) } to { opacity: 1; transform: none } }`}</style>
    </div>
  )
}
