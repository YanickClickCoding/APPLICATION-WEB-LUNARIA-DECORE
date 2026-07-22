import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import api from '@/services/api'
import { useToastStore } from '@/stores/useToastStore'
import { useClientPaging } from '@/hooks/useClientPaging'
import Pagination from '@/components/admin/Pagination'
import type { Review } from '@/types'

function Stars({ value }: { value: number }) {
  return (
    <div style={{ display: 'flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Icon key={s} name="star" size={13} sw={0}
          color="transparent" fill={s <= value ? 'var(--gold)' : 'var(--line)'} />
      ))}
    </div>
  )
}

const STATUS: Record<string, { label: string; bg: string; color: string }> = {
  EN_ATTENTE: { label: 'En attente', bg: 'var(--gold-soft)', color: '#8a5a10' },
  APPROUVE:   { label: 'Approuvé', bg: 'rgba(62,196,122,.12)', color: '#2c9c5e' },
  REFUSE:     { label: 'Refusé', bg: 'var(--coral-soft)', color: 'var(--coral-deep)' },
}

export default function AdminReviews() {
  const qc = useQueryClient()
  const toast = useToastStore()

  const { data, isLoading } = useQuery<Review[]>({
    queryKey: ['admin-reviews'],
    queryFn: () => api.get<Review[]>('/reviews?limit=50').then((r) => r.data),
  })

  const moderate = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approve' | 'reject' }) =>
      action === 'approve' ? api.patch(`/reviews/${id}/approve`) : api.delete(`/reviews/${id}`),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ['admin-reviews'] }); toast.success(v.action === 'approve' ? 'Avis approuvé' : 'Avis refusé') },
  })

  // Mise en avant sur l'accueil : (dé)sélectionne un avis approuvé pour la vitrine.
  const feature = useMutation({
    mutationFn: ({ id, featured }: { id: string; featured: boolean }) =>
      api.patch(`/reviews/${id}/featured`, { featured }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: ['admin-reviews'] }); toast.success(v.featured ? 'Avis mis en avant sur l’accueil' : 'Avis retiré de l’accueil') },
    onError: (e: { response?: { data?: { message?: string | string[] } } }) => {
      const m = e?.response?.data?.message
      toast.error('Action impossible', Array.isArray(m) ? m[0] : (m ?? undefined))
    },
  })

  // Maximum d'avis « à la une » (doit correspondre au plafond backend = 3).
  const MAX_FEATURED = 3

  const [search, setSearch] = useState('')
  const reviews = data ?? []
  const pending = reviews.filter((r) => r.status === 'EN_ATTENTE')
  const approved = reviews.filter((r) => r.status === 'APPROUVE')
  const featuredCount = reviews.filter((r) => r.featured).length
  const featuredFull = featuredCount >= MAX_FEATURED
  // Clients ayant DÉJÀ un avis à la une : un seul avis mis en avant par client.
  const clientId = (r: Review) => {
    const c = r.client as { _id?: string } | string | undefined
    return typeof c === 'string' ? c : c?._id
  }
  const featuredClientIds = new Set(
    reviews.filter((r) => r.featured).map(clientId).filter(Boolean) as string[],
  )
  const orderedAll = [...pending, ...reviews.filter((r) => r.status !== 'EN_ATTENTE')]

  // Recherche live : nom du client, titre ou contenu du commentaire.
  const q = search.trim().toLowerCase()
  const filtered = !q ? orderedAll : orderedAll.filter((r) => {
    const c = r.client as { firstName?: string; lastName?: string } | undefined
    const who = `${c?.firstName ?? ''} ${c?.lastName ?? ''}`.toLowerCase()
    return who.includes(q) || (r.title ?? '').toLowerCase().includes(q) || (r.comment ?? '').toLowerCase().includes(q)
  })

  const { page, setPage, totalPages, pageItems: ordered, total } = useClientPaging(filtered, 10)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">Modération</div>
          <h1 className="display" style={{ fontSize: 36, margin: '6px 0 0' }}>Avis clients</h1>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {pending.length > 0 && (
            <span className="tag" style={{ background: 'var(--gold-soft)', color: '#8a5a10' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--gold)' }} /> {pending.length} en attente
            </span>
          )}
          <span className="tag" style={{ background: 'var(--ivory-2)', color: 'var(--muted)' }}>{approved.length} approuvés</span>
          <span className="tag" style={{ background: 'var(--gold-soft)', color: '#8a5a10', fontWeight: 700 }}>
            <Icon name="star" size={12} sw={0} color="transparent" fill="var(--gold)" /> {featuredCount}/{MAX_FEATURED} à la une
          </span>
        </div>
      </div>

      <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 18px', maxWidth: 720 }}>
        L'étoile <Icon name="star" size={12} sw={1.4} color="var(--muted)" /> sur un avis approuvé le met en avant dans la section « témoignages » de l'accueil. Vous pouvez en sélectionner {MAX_FEATURED} au maximum.
      </p>

      <div style={{ position: 'relative', maxWidth: 360, marginBottom: 18 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
        <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un avis (client, texte)…" />
      </div>

      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>Chargement…</div>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>
          <Icon name="star" size={40} color="var(--line)" style={{ margin: '0 auto 12px' }} />
          <div>{search ? 'Aucun avis pour cette recherche' : "Aucun avis pour l'instant"}</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {ordered.map((review) => {
            const st = STATUS[review.status] ?? STATUS.EN_ATTENTE
            const client = review.client as { firstName?: string; lastName?: string } | undefined
            return (
              <div key={review._id} className="card"
                style={{ padding: 22, boxShadow: 'var(--sh-sm)', borderColor: review.status === 'EN_ATTENTE' ? 'rgba(239,168,56,.4)' : 'var(--line-2)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', gap: 14, flex: 1, minWidth: 0 }}>
                    <div style={{ width: 42, height: 42, borderRadius: '50%', background: 'var(--coral-soft)', color: 'var(--coral)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }}>
                      {client?.firstName?.[0]?.toUpperCase() ?? 'C'}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
                        <span style={{ fontSize: 14.5, fontWeight: 700 }}>{client?.firstName} {client?.lastName}</span>
                        <Stars value={review.rating} />
                        <span className="tag" style={{ background: st.bg, color: st.color, fontWeight: 700 }}>{st.label}</span>
                        {review.featured && (
                          <span className="tag" style={{ background: 'var(--gold-soft)', color: '#8a5a10', fontWeight: 700 }}>
                            <Icon name="star" size={12} sw={0} color="transparent" fill="var(--gold)" /> À la une
                          </span>
                        )}
                      </div>
                      {review.title && <div className="serif" style={{ fontSize: 17, fontWeight: 600, marginBottom: 4 }}>{review.title}</div>}
                      <p style={{ fontSize: 14.5, color: 'var(--muted)', lineHeight: 1.6 }}>{review.comment}</p>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--muted-2)', marginTop: 8 }}>
                        {review.product ? `Produit · ${(review.product as { name?: string })?.name ?? ''}` : review.service ? `Service · ${(review.service as { name?: string })?.name ?? ''}` : 'Avis général'}
                        {' · '}{new Date(review.createdAt).toLocaleDateString('fr-FR')}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    {review.status === 'EN_ATTENTE' && (
                      <>
                        <button onClick={() => moderate.mutate({ id: review._id, action: 'approve' })} disabled={moderate.isPending}
                          title="Approuver" aria-label="Approuver l'avis"
                          style={{ width: 44, height: 44, borderRadius: '50%', border: '1px solid rgba(62,196,122,.3)', background: 'rgba(62,196,122,.08)', color: '#2c9c5e', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Icon name="check" size={16} />
                        </button>
                        <button onClick={() => moderate.mutate({ id: review._id, action: 'reject' })} disabled={moderate.isPending}
                          title="Refuser" aria-label="Refuser l'avis"
                          style={{ width: 44, height: 44, borderRadius: '50%', border: '1px solid var(--coral-soft)', background: 'var(--coral-soft)', color: 'var(--coral-deep)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Icon name="close" size={16} />
                        </button>
                      </>
                    )}
                    {review.status === 'APPROUVE' && (() => {
                      // Bloqué si : quota atteint, OU ce client a déjà un avis à la
                      // une (un seul par client) — sauf si CET avis est déjà celui à la une.
                      const clientHasFeatured = !review.featured && !!clientId(review) && featuredClientIds.has(clientId(review)!)
                      const blocked = !review.featured && (featuredFull || clientHasFeatured)
                      return (
                        <button onClick={() => feature.mutate({ id: review._id, featured: !review.featured })} disabled={feature.isPending || blocked}
                          title={review.featured ? 'Retirer de l’accueil' : clientHasFeatured ? 'Ce client a déjà un avis à la une' : blocked ? `Maximum ${MAX_FEATURED} avis à la une — retirez-en un d’abord` : 'Mettre en avant sur l’accueil'}
                          aria-label={review.featured ? 'Retirer cet avis de l’accueil' : 'Mettre cet avis en avant sur l’accueil'}
                          style={{ width: 44, height: 44, borderRadius: '50%', cursor: blocked ? 'not-allowed' : 'pointer', opacity: blocked ? 0.4 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
                            border: review.featured ? '1px solid var(--gold)' : '1px solid var(--line-2)',
                            background: review.featured ? 'var(--gold-soft)' : 'var(--paper)' }}>
                          <Icon name="star" size={17} sw={review.featured ? 0 : 1.6} color={review.featured ? 'transparent' : 'var(--muted)'} fill={review.featured ? 'var(--gold)' : 'none'} />
                        </button>
                      )
                    })()}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={10} />
    </div>
  )
}
