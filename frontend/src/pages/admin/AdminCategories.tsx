import { useEffect, useRef, useState } from 'react'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import api from '@/services/api'
import { productsService } from '@/services/products.service'
import { isBadImageUrl } from '@/utils/isImageUrl'
import { useClientPaging } from '@/hooks/useClientPaging'
import Pagination from '@/components/admin/Pagination'
import type { Category } from '@/types'

// Nombre maximal de catégories (doit rester aligné avec le garde-fou backend).
const MAX_CATEGORIES = 21

export default function AdminCategories() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Category | null>(null)
  const [form, setForm] = useState({ name: '', description: '', image: '', order: '0', isActive: true })
  const [uploading, setUploading] = useState(false)
  const [search, setSearch] = useState('')
  const [toDelete, setToDelete] = useState<Category | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<Category[]>('/categories/admin')
      setCategories(res.data ?? [])
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Erreur chargement catégories')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const openCreate = () => {
    if (categories.length >= MAX_CATEGORIES) {
      setError(`Limite atteinte : ${MAX_CATEGORIES} catégories maximum.`)
      return
    }
    setEditing(null)
    setForm({ name: '', description: '', image: '', order: String(categories.length), isActive: true })
    setModalOpen(true)
  }

  const openEdit = (c: Category) => {
    setEditing(c)
    setForm({ name: c.name, description: c.description ?? '', image: c.image ?? '', order: String(c.order ?? 0), isActive: c.isActive ?? true })
    setModalOpen(true)
  }

  const onUpload = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const { data } = await productsService.uploadImages([file])
      const url = data.urls?.[0]
      if (url) setForm((f) => ({ ...f, image: url }))
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Échec du téléversement. Vérifiez la configuration Cloudinary du serveur.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const onSave = async () => {
    const payload = { name: form.name.trim(), description: form.description.trim(), image: form.image.trim(), order: Number(form.order) || 0, isActive: form.isActive }
    setLoading(true)
    setError(null)
    try {
      if (editing) await api.patch(`/categories/${editing._id}`, payload)
      else await api.post('/categories', payload)
      setModalOpen(false)
      setEditing(null)
      await load()
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Erreur sauvegarde catégorie')
    } finally {
      setLoading(false)
    }
  }

  const onDelete = async (c: Category) => {
    setLoading(true)
    setError(null)
    try {
      await api.delete(`/categories/${c._id}`)
      await load()
    } catch (e: any) {
      setError(e?.response?.data?.message ?? e?.message ?? 'Erreur suppression catégorie')
    } finally {
      setLoading(false)
    }
  }

  const filtered = categories.filter((c) =>
    !search || `${c.name} ${c.slug ?? ''}`.toLowerCase().includes(search.toLowerCase()),
  )
  const { page, setPage, totalPages, pageItems: pageCats, total } = useClientPaging(filtered, 15)

  return (
    <div className="lun-admin-page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18, gap: 14, flexWrap: 'wrap' }}>
        <div>
          <h1 className="display" style={{ fontSize: 36, margin: 0 }}>Catégories</h1>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{categories.length} / {MAX_CATEGORIES} catégorie{categories.length > 1 ? 's' : ''}</div>
        </div>
        <button className="btn btn-primary" onClick={openCreate} disabled={categories.length >= MAX_CATEGORIES}
          title={categories.length >= MAX_CATEGORIES ? `Limite de ${MAX_CATEGORIES} catégories atteinte` : undefined}
          style={{ whiteSpace: 'nowrap', ...(categories.length >= MAX_CATEGORIES ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}>
          <Icon name="plus" size={17} color="#fff" /> Nouvelle catégorie
        </button>
      </div>

      <div style={{ position: 'relative', maxWidth: 360, marginBottom: 18 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
        <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une catégorie…" />
      </div>

      {error && (
        <div style={{ background: 'rgba(255,45,142,.08)', color: 'var(--coral-deep)', border: '1px solid rgba(255,45,142,.25)', padding: '10px 14px', borderRadius: 'var(--r-md)', marginBottom: 16 }}>
          {error}
        </div>
      )}

      <div className="lun-table" style={{ background: 'var(--paper)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '56px 2fr 2fr 80px 100px 110px', padding: '14px 24px', fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.06em', borderBottom: '1px solid var(--line-2)' }}>
          <span></span>
          <span>Nom</span>
          <span>Slug</span>
          <span>Ordre</span>
          <span>Statut</span>
          <span style={{ justifySelf: 'end' }}>Actions</span>
        </div>

        {loading && categories.length === 0 && <div style={{ padding: 24, color: 'var(--muted)' }}>Chargement…</div>}
        {!loading && filtered.length === 0 && <div style={{ padding: 24, color: 'var(--muted)' }}>{search ? 'Aucune catégorie pour cette recherche' : 'Aucune catégorie'}</div>}

        {pageCats.map((c, i) => (
          <div key={c._id} style={{ display: 'grid', gridTemplateColumns: '56px 2fr 2fr 80px 100px 110px', alignItems: 'center', padding: '14px 24px', borderBottom: i < pageCats.length - 1 ? '1px solid var(--line-2)' : 'none', fontSize: 14 }}>
            <div style={{ width: 40, height: 40, borderRadius: 'var(--r-sm)', overflow: 'hidden', border: '1px solid var(--line-2)', background: 'var(--ivory-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {c.image
                ? <img src={c.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                : <Icon name="image" size={17} color="var(--muted-2)" />}
            </div>
            <span className="serif" style={{ fontSize: 17, fontWeight: 600 }}>{c.name}</span>
            <span className="mono" style={{ fontSize: 12.5, color: 'var(--muted)' }}>{c.slug}</span>
            <span style={{ color: 'var(--muted)' }}>{c.order ?? 0}</span>
            <span className="tag" style={{ background: 'var(--ivory-2)', color: c.isActive ? '#3ec47a' : 'var(--muted)', fontWeight: 700, justifySelf: 'start' }}>
              ● {c.isActive ? 'Active' : 'Masquée'}
            </span>
            <div style={{ display: 'flex', gap: 20, color: 'var(--muted)', justifySelf: 'end' }}>
              <button type="button" onClick={() => openEdit(c)} aria-label={`Modifier la catégorie ${c.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex' }}><Icon name="edit" size={17} /></button>
              <button type="button" onClick={() => setToDelete(c)} aria-label={`Supprimer la catégorie ${c.name}`} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--coral-deep)' }}><Icon name="trash" size={17} /></button>
            </div>
          </div>
        ))}
      </div>

      <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={15} />

      {modalOpen && (
        <div role="dialog" aria-modal="true" aria-label="Catégorie" style={{ position: 'fixed', inset: 0, background: 'rgba(43,20,36,.55)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, maxHeight: '92vh', background: 'var(--paper)', borderRadius: 'var(--r-lg)', border: '1px solid var(--line-2)', boxShadow: 'var(--sh-lg)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--line-2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <h2 className="display" style={{ fontSize: 24, margin: 0 }}>{editing ? 'Modifier la catégorie' : 'Nouvelle catégorie'}</h2>
              <button onClick={() => setModalOpen(false)} className="btn btn-ghost btn-sm">Fermer</button>
            </div>

            <div style={{ padding: 24, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 600 }}>
                Nom de la catégorie
                <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="field" placeholder="Ex: Baby shower" />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 600 }}>
                Description <span style={{ fontWeight: 400, color: 'var(--muted-2)', fontSize: 12 }}>(facultatif)</span>
                <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="field" rows={3} style={{ resize: 'vertical' }} />
              </label>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 600 }}>
                Image <span style={{ fontWeight: 400, color: 'var(--muted-2)', fontSize: 12 }}>(facultatif — sinon une image par défaut est utilisée)</span>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                  <div style={{ width: 92, height: 92, flexShrink: 0, borderRadius: 'var(--r-md)', overflow: 'hidden', border: '1px solid var(--line-2)', background: 'var(--ivory-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {form.image
                      ? <img src={form.image} alt="Aperçu de la catégorie" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <Icon name="image" size={26} color="var(--muted-2)" />}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                    <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onUpload(e.target.files?.[0])} />
                    <button type="button" className="btn btn-ghost btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()} style={{ alignSelf: 'flex-start' }}>
                      <Icon name={uploading ? 'spark' : 'plus'} size={16} color="var(--coral)" />
                      {uploading ? 'Téléversement…' : form.image ? 'Remplacer l’image' : 'Ajouter une image'}
                    </button>
                    {form.image && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm((f) => ({ ...f, image: '' }))} style={{ alignSelf: 'flex-start', color: 'var(--coral)' }}>
                        Retirer
                      </button>
                    )}
                  </div>
                </div>
                {/* Repli : coller un lien direct vers une image */}
                <details style={{ marginTop: 4 }}>
                  <summary style={{ fontSize: 12.5, color: 'var(--muted)', cursor: 'pointer', fontWeight: 400 }}>Ou coller une URL d’image</summary>
                  <input
                    className="field"
                    value={form.image}
                    onChange={(e) => setForm((f) => ({ ...f, image: e.target.value.trim() }))}
                    placeholder="https://exemple.com/photo.jpg"
                    style={{ fontFamily: 'var(--mono)', fontSize: 12.5, marginTop: 8 }}
                  />
                  {isBadImageUrl(form.image) && (
                    <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 'var(--r-sm)', background: '#fff4f4', border: '1px solid #f3c2c2', fontSize: 12.5, color: '#a12b2b', lineHeight: 1.5, fontWeight: 400 }}>
                      <strong>Ce lien n’est pas une image et ne s’affichera pas.</strong><br />
                      Faites clic droit sur l’image → « Copier l’adresse de l’image » (l’URL doit finir par <code>.jpg</code>, <code>.png</code> ou <code>.webp</code>), ou téléversez la photo ci-dessus.
                    </div>
                  )}
                </details>
              </div>

              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 600, width: 120 }}>
                  Ordre
                  <input type="number" value={form.order} onChange={(e) => setForm((f) => ({ ...f, order: e.target.value }))} className="field" />
                </label>
                <label style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, padding: '13px 16px', border: '1px solid var(--line-2)', borderRadius: 'var(--r-md)', cursor: 'pointer', background: form.isActive ? 'var(--coral-soft)' : 'var(--paper)' }}>
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
                  <span style={{ fontSize: 14, fontWeight: 600 }}>Active (visible en boutique)</span>
                </label>
              </div>
            </div>

            <div style={{ padding: '16px 24px', borderTop: '1px solid var(--line-2)', display: 'flex', justifyContent: 'flex-end', gap: 12, flexShrink: 0 }}>
              <button className="btn btn-ghost" onClick={() => setModalOpen(false)}>Annuler</button>
              <button className="btn btn-primary" onClick={onSave} disabled={loading || !form.name.trim()}>
                {loading ? 'En cours…' : editing ? 'Enregistrer' : 'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Supprimer cette catégorie ?"
        message={toDelete ? `La catégorie « ${toDelete.name} » sera supprimée.` : undefined}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => { if (toDelete) { onDelete(toDelete); setToDelete(null) } }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
