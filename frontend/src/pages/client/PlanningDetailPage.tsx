import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, Link } from 'react-router-dom'
import Icon from '@/components/ui/Icon'
import Receipt from '@/components/receipt/Receipt'
import api from '@/services/api'
import { paymentsService } from '@/services/payments.service'
import { useToastStore } from '@/stores/useToastStore'
import type { DecorationPlanning, PlanningStatus } from '@/types'
import { AccountSidebar } from './AccountPage'
// QR d'encaissement espèces — DÉSACTIVÉ (à réactiver plus tard).
// import CashQRModal from '@/components/payment/CashQRModal'

const STATUS_FLOW: { key: string; label: string; desc: string }[] = [
  { key: 'EN_ATTENTE', label: 'Demande envoyée', desc: 'Détails de votre événement reçus' },
  { key: 'DEVIS_ENVOYE', label: 'Devis proposé', desc: 'À valider de votre côté' },
  { key: 'DEVIS_ACCEPTE', label: 'Devis accepté', desc: 'Réservation de la date' },
  { key: 'CONFIRME', label: 'Confirmé', desc: 'Acompte & planning' },
  { key: 'EN_COURS', label: 'En cours', desc: 'Préparation' },
  { key: 'TERMINE', label: 'Installation', desc: 'Le jour J' },
]
const STATUS_LABEL: Record<PlanningStatus, string> = {
  EN_ATTENTE: 'En attente', DEVIS_ENVOYE: 'Devis reçu', DEVIS_ACCEPTE: 'Accepté', DEVIS_REFUSE: 'Refusé',
  CONFIRME: 'Confirmé', EN_COURS: 'En cours', TERMINE: 'Terminé', ANNULE: 'Annulé',
}
const EVENT_TYPES = ['Mariage', 'Anniversaire', 'Saint-Valentin', 'Baptême', 'Cérémonie', 'Autre']

const fmt = (n?: number) => (n ?? 0).toLocaleString('fr-FR') + ' F'
const fmtDate = (d?: string) => d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'

export default function PlanningDetailPage() {
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const toast = useToastStore()
  const navigate = useNavigate()
  const [receiptOpen, setReceiptOpen] = useState(false)
  // QR de paiement espèces — DÉSACTIVÉ (à réactiver plus tard).
  // const [cashQR, setCashQR] = useState<{ token: string; amount: number } | null>(null)

  const { data: planning, isLoading } = useQuery<DecorationPlanning>({
    queryKey: ['planning', id],
    queryFn: () => api.get(`/planning/${id}`).then((r) => r.data),
    enabled: !!id,
    // Statut/devis toujours à jour (l'admin les fait évoluer). Le temps réel
    // passe par le socket (ChatListener → invalidation), ceci est le filet.
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  })

  const respond = useMutation({
    mutationFn: (accept: boolean) => api.patch(`/planning/${id}/${accept ? 'accept' : 'reject'}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['planning', id] })
      qc.invalidateQueries({ queryKey: ['my-plannings'] })
    },
    onError: () => toast.error('Erreur', 'Action impossible pour le moment.'),
  })

  // Édition de la demande, uniquement tant qu'elle est EN_ATTENTE (avant devis).
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ eventType: 'Mariage', eventDate: '', locationType: 'Domicile', ville: 'Cotonou', address: '', guestCount: '', budgetMin: '', budgetMax: '', description: '' })
  const setF = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  // Ouvre le formulaire pré-rempli avec les valeurs actuelles de la demande.
  const openEdit = () => {
    if (!planning) return
    setForm({
      eventType: planning.eventType || 'Mariage',
      eventDate: planning.eventDate ? new Date(planning.eventDate).toISOString().split('T')[0] : '',
      locationType: planning.eventLocation?.type || 'Domicile',
      ville: planning.eventLocation?.ville || 'Cotonou',
      address: planning.eventLocation?.address || '',
      guestCount: planning.guestCount ? String(planning.guestCount) : '',
      budgetMin: planning.budgetMin ? String(planning.budgetMin) : '',
      budgetMax: planning.budgetMax ? String(planning.budgetMax) : '',
      description: planning.description || '',
    })
    setEditing(true)
  }

  const resend = useMutation({
    mutationFn: () => api.patch(`/planning/${id}`, {
      eventType: form.eventType, eventDate: form.eventDate,
      eventLocation: { type: form.locationType, address: form.address, ville: form.ville },
      guestCount: form.guestCount ? Number(form.guestCount) : undefined,
      budgetMin: form.budgetMin ? Number(form.budgetMin) : undefined,
      budgetMax: form.budgetMax ? Number(form.budgetMax) : undefined,
      description: form.description,
    }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['planning', id] })
      qc.invalidateQueries({ queryKey: ['my-plannings'] })
      // Si un devis existait, il est réinitialisé (le serveur repasse à « En
      // attente ») → on prévient le client qu'un nouveau devis suivra.
      const hadQuote = !!planning?.quote || planning?.status !== 'EN_ATTENTE'
      toast.success('Demande renvoyée', hadQuote
        ? 'Votre demande a changé : notre équipe vous renverra un devis à jour.'
        : 'Notre équipe reçoit votre demande mise à jour.')
      setEditing(false)
    },
    onError: (e) => toast.error('Modification impossible',
      (e as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Réessayez.'),
  })

  const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }

  const currentIdx = planning ? STATUS_FLOW.findIndex((s) => s.key === planning.status) : -1

  // Paiement du devis : acompte de 30 % pour réserver, puis solde. Doit rester
  // aligné avec PLANNING_DEPOSIT_RATE côté backend (source de vérité du montant).
  const DEPOSIT_RATE = 0.3
  const quoteAmount = Number(planning?.quote?.amount) || 0
  const paid = Number(planning?.paidAmount) || 0
  const remaining = Math.max(0, quoteAmount - paid)
  const deposit = Math.min(Math.round(quoteAmount * DEPOSIT_RATE), remaining)
  // On peut payer dès que le devis est accepté (ou déjà confirmé/en cours) et
  // qu'il reste un solde. « Acompte » tant que rien n'est versé, « solde » ensuite.
  const canPay = !!planning && ['DEVIS_ACCEPTE', 'CONFIRME', 'EN_COURS'].includes(planning.status) && remaining > 0
  // Le client peut modifier sa demande tant qu'aucun acompte n'est réglé et que
  // l'événement n'est pas déjà en cours/terminé/annulé. Modifier après un devis
  // le rend caduc → l'admin re-chiffrera (géré côté serveur).
  const canEdit = !!planning && paid === 0 && !['EN_COURS', 'TERMINE', 'ANNULE'].includes(planning.status)
  const payingDeposit = paid === 0
  const payAmount = payingDeposit ? deposit : remaining
  const goPay = async (mode: 'ONLINE' | 'CASH') => {
    if (!planning) return
    const type = payingDeposit ? 'ACOMPTE' : 'SOLDE'
    if (mode === 'CASH') {
      // Espèces : trace CASH en attente ; l'admin confirmera l'encaissement via
      // « Marquer encaissé » (/admin/paiements). L'événement ne peut passer à
      // TERMINÉ qu'après confirmation du paiement.
      try {
        await paymentsService.initiateCash({ planningId: planning._id, amount: payAmount, type })
        toast.success('Enregistré', `${payingDeposit ? 'Acompte' : 'Solde'} à régler en espèces.`)
        qc.invalidateQueries({ queryKey: ['planning', id] })
        // ─── QR d'encaissement (DÉSACTIVÉ, à réactiver plus tard) ───
        // setCashQR({ token: data.confirmToken, amount: data.amount })
      } catch {
        toast.error('Erreur', 'Enregistrement du paiement en espèces impossible.')
      }
      return
    }
    navigate(`/paiement/new?planningId=${planning._id}&amount=${payAmount}&type=${type}`)
  }

  // Discussion liée à cette planification : ouvre la messagerie avec un premier
  // message déjà contextualisé (adapté au type d'événement) + un bandeau d'accueil
  // WhatsApp. Disponible dès que le devis est accepté.
  const canDiscuss = !!planning && !['EN_ATTENTE', 'DEVIS_ENVOYE', 'DEVIS_REFUSE', 'ANNULE'].includes(planning.status)
  const goDiscuss = () => {
    if (!planning) return
    // Message d'ouverture naturel selon le type d'événement.
    const type = (planning.eventType || '').toLowerCase()
    const msg = `Bonjour, je souhaite échanger au sujet de mon ${type || 'événement'} (${planning.planningNumber}). `
    // wa=1 → affiche le bandeau WhatsApp d'accueil en haut du fil.
    navigate(`/compte/messages?prefill=${encodeURIComponent(msg)}&wa=1`)
  }

  return (
    <div className="lun-acc">
      <AccountSidebar />
      <div style={{ flex: 1, minWidth: 0 }}>
        <Link to="/compte/planification" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, color: 'var(--muted)', textDecoration: 'none', marginBottom: 16 }}>
          <Icon name="chevr" size={16} color="var(--muted)" /> Retour aux événements
        </Link>

        {isLoading ? (
          <div style={{ padding: 40, textAlign: 'center' }}><div style={{ width: 32, height: 32, border: '2px solid var(--line)', borderTopColor: 'var(--coral)', borderRadius: '50%', margin: '0 auto', animation: 'lun-spin .7s linear infinite' }} /></div>
        ) : !planning ? (
          <div className="card" style={{ padding: 48, textAlign: 'center' }}>
            <p style={{ color: 'var(--muted)', marginBottom: 16 }}>Événement introuvable.</p>
            <button onClick={() => navigate('/compte/planification')} className="btn btn-primary">Mes événements</button>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>{planning.planningNumber}</div>
                <h1 className="display" style={{ fontSize: 40, margin: '4px 0 0' }}>{planning.eventType}</h1>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
                <span className="tag" style={{ background: 'var(--gold-soft)', color: '#8a5a10', fontWeight: 700 }}>{STATUS_LABEL[planning.status]}</span>
                {canEdit && !editing && (
                  <button onClick={openEdit} className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Icon name="edit" size={15} color="var(--coral)" /> Modifier ma demande
                  </button>
                )}
                {canDiscuss && (
                  <button onClick={goDiscuss} className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Icon name="chat" size={15} color="var(--coral)" /> Discussion
                  </button>
                )}
                {planning.status === 'TERMINE' && (
                  <button onClick={() => setReceiptOpen(true)} className="btn btn-ghost btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Icon name="box" size={15} color="var(--ink)" /> Reçu
                  </button>
                )}
              </div>
            </div>

            {editing ? (
              <div className="card" style={{ padding: 28, margin: '24px 0', boxShadow: 'var(--sh-sm)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                  <h3 className="serif" style={{ fontSize: 22, fontWeight: 600 }}>Modifier votre demande</h3>
                  <button onClick={() => setEditing(false)} className="lun-icon-btn" aria-label="Fermer"><Icon name="close" size={18} color="var(--muted)" /></button>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>Type d'événement</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 24 }}>
                  {EVENT_TYPES.map((c) => (
                    <span key={c} className={`chip ${form.eventType === c ? 'chip-active' : ''}`} onClick={() => setF('eventType', c)}>{c}</span>
                  ))}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
                  <div><label style={lbl}>Date de l'événement</label><input type="date" className="field" style={{ colorScheme: 'light' }} value={form.eventDate} onChange={(e) => setF('eventDate', e.target.value)} min={new Date().toISOString().split('T')[0]} /></div>
                  <div><label style={lbl}>Nombre d'invités</label><input type="number" className="field" value={form.guestCount} onChange={(e) => setF('guestCount', e.target.value)} placeholder="80" /></div>
                  <div><label style={lbl}>Lieu / quartier</label><input className="field" value={form.address} onChange={(e) => setF('address', e.target.value)} placeholder="Cocotomey, Calavi" /></div>
                  <div><label style={lbl}>Ville</label><input className="field" value={form.ville} onChange={(e) => setF('ville', e.target.value)} /></div>
                  <div><label style={lbl}>Budget min (F)</label><input type="number" className="field" value={form.budgetMin} onChange={(e) => setF('budgetMin', e.target.value)} placeholder="150 000" /></div>
                  <div><label style={lbl}>Budget max (F)</label><input type="number" className="field" value={form.budgetMax} onChange={(e) => setF('budgetMax', e.target.value)} placeholder="250 000" /></div>
                </div>
                <div style={{ margin: '20px 0 6px', ...lbl }}>Décrivez votre rêve</div>
                <textarea className="field" rows={4} style={{ resize: 'vertical' }} value={form.description} onChange={(e) => setF('description', e.target.value)}
                  placeholder="Une ambiance romantique en rouge et or, avec une arche florale pour la demande en mariage…" />
                <div style={{ display: 'flex', gap: 10, marginTop: 22, flexWrap: 'wrap' }}>
                  <button onClick={() => resend.mutate()} disabled={!form.eventDate || resend.isPending} className="btn btn-primary">
                    {resend.isPending ? 'Envoi…' : <>Renvoyer la demande <Icon name="send" size={16} color="#fff" /></>}
                  </button>
                  <button onClick={() => setEditing(false)} className="btn btn-ghost">Annuler</button>
                </div>
              </div>
            ) : (
            <div className="card" style={{ padding: 22, margin: '24px 0', boxShadow: 'var(--sh-sm)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 18 }}>
                {[
                  ['Date', fmtDate(planning.eventDate)],
                  ['Lieu', [planning.eventLocation?.ville, planning.eventLocation?.address].filter(Boolean).join(' · ') || '—'],
                  ['Invités', planning.guestCount ? String(planning.guestCount) : '—'],
                  ['Budget', planning.budgetMin || planning.budgetMax ? `${fmt(planning.budgetMin)} – ${fmt(planning.budgetMax)}` : '—'],
                ].map(([l, v]) => (
                  <div key={l}>
                    <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, marginBottom: 4 }}>{l}</div>
                    <div style={{ fontSize: 15, fontWeight: 600 }}>{v}</div>
                  </div>
                ))}
              </div>
              {planning.description && (
                <div style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid var(--line-2)' }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600, marginBottom: 6 }}>Votre demande</div>
                  <p style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--ink)' }}>{planning.description}</p>
                </div>
              )}
            </div>
            )}

            {planning.status === 'DEVIS_ENVOYE' && planning.quote && (
              <div style={{ background: 'var(--coral-soft)', borderRadius: 'var(--r-md)', padding: 20, marginBottom: 24 }}>
                <div style={{ fontSize: 12, color: 'var(--coral-deep)', fontWeight: 700 }}>Devis proposé</div>
                <div className="display" style={{ fontSize: 30, margin: '6px 0' }}>{fmt(planning.quote.amount)}</div>
                <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 16 }}>{planning.quote.description}</p>
                <div style={{ display: 'flex', gap: 10, maxWidth: 320 }}>
                  <button onClick={() => respond.mutate(true)} disabled={respond.isPending} className="btn btn-primary btn-sm" style={{ flex: 1 }}>Accepter</button>
                  <button onClick={() => respond.mutate(false)} disabled={respond.isPending} className="btn btn-ghost btn-sm" style={{ flex: 1 }}>Refuser</button>
                </div>
              </div>
            )}

            {/* Paiement du devis : acompte pour réserver, puis solde. */}
            {canPay && (
              <div style={{ background: 'var(--gold-soft)', border: '1px solid var(--gold)', borderRadius: 'var(--r-md)', padding: 20, marginBottom: 24 }}>
                <div style={{ fontSize: 12, color: '#8a5a10', fontWeight: 700 }}>
                  {payingDeposit ? 'Réservez votre date' : 'Solde à régler'}
                </div>
                <div className="display" style={{ fontSize: 30, margin: '6px 0 2px' }}>{fmt(payAmount)}</div>
                <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>
                  {payingDeposit
                    ? `Acompte de 30 % sur un devis de ${fmt(quoteAmount)} pour bloquer la date. Le solde de ${fmt(remaining - deposit)} se règle ensuite.`
                    : `Il reste ${fmt(remaining)} à payer sur le devis de ${fmt(quoteAmount)}.`}
                </p>
                {paid > 0 && (
                  <div style={{ fontSize: 12.5, color: 'var(--gold)', fontWeight: 600, marginBottom: 12 }}>Déjà réglé : {fmt(paid)}</div>
                )}
                <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
                  <button onClick={() => goPay('ONLINE')} className="btn btn-primary">
                    <Icon name="card" size={16} color="#fff" /> Payer en ligne ({fmt(payAmount)})
                  </button>
                  <button onClick={() => goPay('CASH')} className="btn btn-ghost">
                    <Icon name="truck" size={16} color="var(--ink)" /> Payer en espèces
                  </button>
                </div>
              </div>
            )}

            {/* Devis entièrement réglé : petit rappel rassurant. */}
            {!!planning && quoteAmount > 0 && remaining === 0 && paid > 0 && (
              <div style={{ background: 'rgba(62,196,122,.12)', border: '1px solid #3ec47a', borderRadius: 'var(--r-md)', padding: 16, marginBottom: 24, display: 'flex', alignItems: 'center', gap: 12 }}>
                <Icon name="check" size={20} color="#2ea862" />
                <div style={{ fontSize: 14, fontWeight: 600, color: '#2ea862' }}>Devis entièrement réglé ({fmt(paid)}) — merci !</div>
              </div>
            )}

            <h3 className="serif" style={{ fontSize: 22, fontWeight: 600, marginBottom: 18 }}>Suivi</h3>
            <div className="card" style={{ padding: 28, boxShadow: 'var(--sh-sm)' }}>
              {STATUS_FLOW.map((s, i) => {
                const done = i < currentIdx, active = i === currentIdx
                return (
                  <div key={s.key} style={{ display: 'flex', gap: 16, paddingBottom: i < STATUS_FLOW.length - 1 ? 22 : 0, position: 'relative' }}>
                    {i < STATUS_FLOW.length - 1 && <div style={{ position: 'absolute', left: 13, top: 26, bottom: 4, width: 2, background: done ? 'var(--coral)' : 'var(--line)' }} />}
                    <div style={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0, zIndex: 1, background: done ? 'var(--coral)' : active ? 'var(--gold)' : 'var(--ivory-2)', border: done || active ? 'none' : '2px solid var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {done ? <Icon name="check" size={15} color="#fff" /> : active ? <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#fff' }} /> : null}
                    </div>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: active ? 700 : 600, color: done || active ? 'var(--ink)' : 'var(--muted-2)' }}>{s.label}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{s.desc}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>

      {receiptOpen && planning && <Receipt planning={planning} onClose={() => setReceiptOpen(false)} />}

      {/* QR d'encaissement espèces — DÉSACTIVÉ (à réactiver plus tard) :
      <CashQRModal open={!!cashQR} token={cashQR?.token ?? ''} amount={cashQR?.amount ?? 0} onClose={() => setCashQR(null)} /> */}
      <style>{`@keyframes lun-spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
