import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import api from '@/services/api'
import { useToastStore } from '@/stores/useToastStore'
import { useClientPaging } from '@/hooks/useClientPaging'
import Pagination from '@/components/admin/Pagination'
import BulkBar, { checkboxStyle } from '@/components/admin/BulkBar'

interface Promo {
  _id: string
  code: string
  description?: string
  type: 'POURCENTAGE' | 'MONTANT_FIXE'
  value: number
  minOrderAmount: number
  maxUses?: number
  usedCount: number
  validFrom?: string
  validUntil?: string
  isActive: boolean
}

const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }

type PromoBulk = 'activate' | 'deactivate' | 'delete'
const PROMO_BULK: { action: PromoBulk; label: string; danger?: boolean }[] = [
  { action: 'activate', label: 'Activer' },
  { action: 'deactivate', label: 'Désactiver' },
  { action: 'delete', label: 'Supprimer', danger: true },
]

/** Formulaire de création OU de modification (si `editing` est fourni). */
function PromoForm({ onClose, editing }: { onClose: () => void; editing?: Promo | null }) {
  const qc = useQueryClient()
  const toast = useToastStore()
  const [form, setForm] = useState({
    code: editing?.code ?? '',
    description: editing?.description ?? '',
    type: editing?.type ?? 'POURCENTAGE',
    value: editing ? String(editing.value) : '',
    minOrderAmount: editing?.minOrderAmount ? String(editing.minOrderAmount) : '',
    maxUses: editing?.maxUses ? String(editing.maxUses) : '',
    validUntil: editing?.validUntil ? editing.validUntil.slice(0, 10) : '',
  })
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const save = useMutation({
    mutationFn: (): Promise<unknown> => {
      const payload = {
        code: form.code.trim().toUpperCase(),
        description: form.description,
        type: form.type,
        value: Number(form.value),
        minOrderAmount: form.minOrderAmount ? Number(form.minOrderAmount) : 0,
        // En modification, un champ vidé doit être effacé côté serveur (null) :
        // undefined serait simplement ignoré et l'ancienne valeur resterait.
        maxUses: form.maxUses ? Number(form.maxUses) : editing ? null : undefined,
        validUntil: form.validUntil || (editing ? null : undefined),
      }
      return editing
        ? api.patch<unknown>(`/promos/${editing._id}`, payload)
        : api.post<unknown>('/promos', { ...payload, isActive: true })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-promos'] })
      toast.success(editing ? 'Code promo modifié' : 'Code promo créé')
      onClose()
    },
    onError: (e: any) => toast.error('Erreur', e?.response?.data?.message ?? 'Code déjà existant ou invalide'),
  })

  return (
    <div role="dialog" aria-modal="true" aria-label="Code promo"
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(43,20,36,.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ width: '100%', maxWidth: 460, maxHeight: '90vh', overflowY: 'auto', boxShadow: 'var(--sh-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px', borderBottom: '1px solid var(--line-2)' }}>
          <h2 className="serif" style={{ fontSize: 24, fontWeight: 600 }}>{editing ? 'Modifier le code promo' : 'Nouveau code promo'}</h2>
          <button onClick={onClose} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--muted)' }}><Icon name="close" size={20} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate() }} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div><label style={lbl}>Code *</label><input required className="field mono" style={{ textTransform: 'uppercase', fontFamily: 'var(--mono)' }} value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="SAINTVALENTIN25" /></div>
          <div><label style={lbl}>Description</label><input className="field" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Saint-Valentin 2026" /></div>
          <div className="lun-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label style={lbl}>Type *</label>
              <select className="field" style={{ cursor: 'pointer' }} value={form.type} onChange={(e) => set('type', e.target.value)}>
                <option value="POURCENTAGE">Pourcentage (%)</option>
                <option value="MONTANT_FIXE">Montant fixe (F)</option>
              </select>
            </div>
            <div><label style={lbl}>Valeur *</label><input required type="number" className="field" value={form.value} onChange={(e) => set('value', e.target.value)} placeholder={form.type === 'POURCENTAGE' ? '20' : '2000'} /></div>
          </div>
          <div className="lun-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div><label style={lbl}>Min. commande</label><input type="number" className="field" value={form.minOrderAmount} onChange={(e) => set('minOrderAmount', e.target.value)} placeholder="0" /></div>
            <div><label style={lbl}>Usages max</label><input type="number" className="field" value={form.maxUses} onChange={(e) => set('maxUses', e.target.value)} placeholder="∞" /></div>
          </div>
          {editing && editing.usedCount > 0 && (
            <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: 0 }}>
              Déjà utilisé {editing.usedCount} fois : les commandes passées gardent la réduction obtenue.
            </p>
          )}
          <div><label style={lbl}>Expire le</label><input type="date" className="field" value={form.validUntil} onChange={(e) => set('validUntil', e.target.value)} /></div>
          <div style={{ display: 'flex', gap: 12, paddingTop: 4 }}>
            <button type="button" onClick={onClose} className="btn btn-ghost" style={{ flex: 1 }}>Annuler</button>
            <button type="submit" disabled={save.isPending} className="btn btn-primary" style={{ flex: 1, opacity: save.isPending ? .6 : 1 }}>
              {save.isPending ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function AdminPromos() {
  const qc = useQueryClient()
  const toast = useToastStore()
  const [showForm, setShowForm] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [toDelete, setToDelete] = useState<Promo | null>(null)
  const [editing, setEditing] = useState<Promo | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkConfirm, setBulkConfirm] = useState(false)

  const { data: promos, isLoading } = useQuery<Promo[]>({
    queryKey: ['admin-promos'],
    queryFn: () => api.get<Promo[]>('/promos').then((r) => r.data),
  })

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.patch(`/promos/${id}`, { isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-promos'] }),
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/promos/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-promos'] }); toast.success('Code supprimé') },
  })

  const toggleOne = (id: string) =>
    setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const runBulk = async (action: PromoBulk) => {
    setBulkBusy(true)
    try {
      const { data } = await api.post<{ matched: number }>('/promos/bulk', { ids: [...selected], action })
      const n = data.matched
      const what = action === 'delete' ? 'supprimé' : action === 'activate' ? 'activé' : 'désactivé'
      toast.success(`${n} code${n > 1 ? 's' : ''} ${what}${n > 1 ? 's' : ''}`)
      setSelected(new Set())
      await qc.invalidateQueries({ queryKey: ['admin-promos'] })
    } catch (e: any) {
      toast.error('Action impossible', e?.response?.data?.message ?? e?.message)
    } finally {
      setBulkBusy(false)
    }
  }

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code)
    setCopied(code)
    setTimeout(() => setCopied(null), 1500)
  }

  const filtered = (promos ?? []).filter((p) =>
    !search || p.code.toLowerCase().includes(search.toLowerCase()),
  )
  const { page, setPage, totalPages, pageItems: rows, total } = useClientPaging(filtered, 12)
  const allPageSelected = rows.length > 0 && rows.every((p) => selected.has(p._id))
  const togglePage = () =>
    setSelected((s) => {
      const n = new Set(s)
      rows.forEach((p) => (allPageSelected ? n.delete(p._id) : n.add(p._id)))
      return n
    })

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, gap: 14 }}>
        <div>
          <div className="eyebrow">Marketing</div>
          <h1 className="display" style={{ fontSize: 36, margin: '6px 0 0' }}>Codes promo</h1>
        </div>
        <button onClick={() => setShowForm(true)} className="btn btn-primary">
          <Icon name="plus" size={17} color="#fff" /> Nouveau code
        </button>
      </div>

      <div style={{ position: 'relative', maxWidth: 360, marginBottom: 18 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
        <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un code…" />
      </div>

      {rows.length > 0 && (
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--muted)', cursor: 'pointer', marginBottom: 12 }}>
          <input type="checkbox" style={checkboxStyle} checked={allPageSelected} onChange={togglePage}
            ref={(el) => { if (el) el.indeterminate = !allPageSelected && rows.some((p) => selected.has(p._id)) }} />
          Tout sélectionner sur cette page
        </label>
      )}

      <BulkBar count={selected.size} noun={['code', 'codes']} actions={PROMO_BULK} busy={bulkBusy}
        onAction={(a) => (a === 'delete' ? setBulkConfirm(true) : runBulk(a))} onClear={() => setSelected(new Set())} />

      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>Chargement…</div>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>
          <Icon name="tag" size={40} color="var(--line)" style={{ margin: '0 auto 12px' }} />
          <div>{search ? 'Aucun code pour cette recherche' : <>Aucun code promo · <button onClick={() => setShowForm(true)} style={{ color: 'var(--coral)', textDecoration: 'underline', cursor: 'pointer', background: 'none', border: 'none' }}>Créer le premier</button></>}</div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
          {rows.map((p) => (
            <div key={p._id} className="card" style={{ padding: 22, boxShadow: 'var(--sh-sm)', opacity: p.isActive || selected.has(p._id) ? 1 : 0.6, borderColor: selected.has(p._id) ? 'var(--coral)' : p.isActive ? 'rgba(255,45,142,.3)' : 'var(--line-2)', background: selected.has(p._id) ? 'var(--coral-soft)' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 10 }}>
                <input type="checkbox" style={{ ...checkboxStyle, marginTop: 3, flexShrink: 0 }} checked={selected.has(p._id)} onChange={() => toggleOne(p._id)} aria-label={`Sélectionner le code ${p.code}`} />
                <button onClick={() => copyCode(p.code)} title="Copier"
                  style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0, marginRight: 'auto' }}>
                  <span className="mono" style={{ color: 'var(--coral)', fontWeight: 700, fontSize: 17, letterSpacing: '.06em' }}>{p.code}</span>
                  <Icon name={copied === p.code ? 'check' : 'plus'} size={13} color={copied === p.code ? '#2c9c5e' : 'var(--muted-2)'} />
                </button>
                <span className="tag" style={{ background: p.isActive ? 'rgba(62,196,122,.12)' : 'var(--ivory-2)', color: p.isActive ? '#2c9c5e' : 'var(--muted)', fontWeight: 700 }}>
                  {p.isActive ? 'Actif' : 'Inactif'}
                </span>
              </div>
              {p.description && <p style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 12 }}>{p.description}</p>}
              <div className="display" style={{ fontSize: 30, marginBottom: 12 }}>
                {p.type === 'POURCENTAGE' ? `−${p.value}%` : `−${p.value.toLocaleString('fr-FR')} F`}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 16, lineHeight: 1.7 }}>
                {p.minOrderAmount > 0 && <div>Min. {p.minOrderAmount.toLocaleString('fr-FR')} F</div>}
                <div>Utilisé {p.usedCount}{p.maxUses ? ` / ${p.maxUses}` : ''} fois</div>
                {p.validUntil && <div>Expire le {new Date(p.validUntil).toLocaleDateString('fr-FR')}</div>}
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => toggle.mutate({ id: p._id, isActive: !p.isActive })} className="btn btn-ghost btn-sm" style={{ flex: 1 }}>
                  {p.isActive ? 'Désactiver' : 'Activer'}
                </button>
                <button onClick={() => setEditing(p)}
                  className="btn btn-ghost btn-sm lun-btn-icon" style={{ width: 42 }} title="Modifier" aria-label={`Modifier le code ${p.code}`}>
                  <Icon name="edit" size={13} />
                </button>
                <button onClick={() => setToDelete(p)}
                  className="btn btn-ghost btn-sm lun-btn-icon" style={{ width: 42 }} title="Supprimer" aria-label={`Supprimer le code ${p.code}`}>
                  <Icon name="trash" size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={12} />

      {showForm && <PromoForm onClose={() => setShowForm(false)} />}
      {editing && <PromoForm key={editing._id} editing={editing} onClose={() => setEditing(null)} />}

      <ConfirmDialog
        open={bulkConfirm}
        title={`Supprimer ${selected.size} code${selected.size > 1 ? 's' : ''} promo ?`}
        message="Les codes sélectionnés seront supprimés définitivement ; les clients ne pourront plus les utiliser."
        confirmLabel="Supprimer"
        danger
        onConfirm={() => { setBulkConfirm(false); runBulk('delete') }}
        onCancel={() => setBulkConfirm(false)}
      />

      <ConfirmDialog
        open={!!toDelete}
        title="Supprimer ce code promo ?"
        message={toDelete ? `Le code « ${toDelete.code} » sera supprimé.` : undefined}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => { if (toDelete) { remove.mutate(toDelete._id); setToDelete(null) } }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
