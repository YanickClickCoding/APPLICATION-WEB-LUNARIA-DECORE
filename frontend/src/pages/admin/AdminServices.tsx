import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import api from '@/services/api'
import { productsService } from '@/services/products.service'
import { useToastStore } from '@/stores/useToastStore'
import { isBadImageUrl } from '@/utils/isImageUrl'
import { useClientPaging } from '@/hooks/useClientPaging'
import Pagination from '@/components/admin/Pagination'
import type { DecorationService, Category } from '@/types'

const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }

function ServiceForm({ service, categories, onClose }: { service?: DecorationService; categories: Category[]; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToastStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const isEdit = !!service

  const [form, setForm] = useState({
    name: service?.name ?? '',
    shortDescription: service?.shortDescription ?? '',
    description: service?.description ?? '',
    basePrice: service?.basePrice ?? '',
    priceNote: service?.priceNote ?? '',
    category: typeof service?.category === 'object' ? service.category._id : (service?.category ?? ''),
    duration: service?.duration ?? '',
    includes: service?.includes?.join('\n') ?? '',
    // Options en supplément (facultatives) : une par ligne « Nom | Prix ».
    // Ex. « Ours en peluche géant | 8000 ». Affichées sur la fiche service.
    options: service?.options?.map((o) => `${o.name} | ${o.price}`).join('\n') ?? '',
    // 1re image = image principale du service (affichée en boutique).
    images: service?.images?.join('\n') ?? '',
    isFeatured: service?.isFeatured ?? false,
  })
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }))

  const imageList = form.images.split(/[\n,]/).map((s) => s.trim()).filter(Boolean)
  const badImageUrls = imageList.filter((u) => isBadImageUrl(u))

  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(true)
    setUploadError(null)
    try {
      const { data } = await productsService.uploadImages(Array.from(files))
      if (data.urls?.length) set('images', [...imageList, ...data.urls].join('\n'))
    } catch (e: any) {
      setUploadError(e?.response?.data?.message ?? e?.message ?? 'Échec du téléversement.')
    } finally {
      setUploading(false)
    }
  }

  const save = useMutation({
    mutationFn: () => {
      // Options « Nom | Prix » (une par ligne) → [{ name, price }]. On ignore les
      // lignes sans nom et on force un prix numérique (0 si absent/invalide).
      const options = form.options
        .split('\n')
        .map((line) => {
          const [name, price] = line.split('|')
          return { name: (name ?? '').trim(), price: Number((price ?? '').trim().replace(/[^\d.]/g, '')) || 0 }
        })
        .filter((o) => o.name)
      const body = {
        ...form,
        basePrice: Number(form.basePrice),
        includes: form.includes.split('\n').map((s) => s.trim()).filter(Boolean),
        options,
        images: imageList,
      }
      return isEdit ? api.patch(`/services/${service!._id}`, body) : api.post('/services', body)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-services'] }); toast.success(isEdit ? 'Service modifié' : 'Service créé'); onClose() },
    onError: () => toast.error('Erreur', 'Enregistrement impossible'),
  })

  return (
    <div role="dialog" aria-modal="true" aria-label="Service de décoration"
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(43,20,36,.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', boxShadow: 'var(--sh-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px', borderBottom: '1px solid var(--line-2)', position: 'sticky', top: 0, background: 'var(--paper)', borderRadius: 'var(--r-md) var(--r-md) 0 0' }}>
          <h2 className="serif" style={{ fontSize: 24, fontWeight: 600 }}>{isEdit ? 'Modifier le service' : 'Nouveau service'}</h2>
          <button onClick={onClose} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--muted)' }}><Icon name="close" size={20} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate() }} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div><label style={lbl}>Nom *</label><input required className="field" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Chambre Romantique Prestige" /></div>
          <div><label style={lbl}>Accroche</label><input className="field" value={form.shortDescription} onChange={(e) => set('shortDescription', e.target.value)} placeholder="L'expérience romantique ultime" /></div>
          <div><label style={lbl}>Description *</label><textarea required rows={3} className="field" style={{ resize: 'none' }} value={form.description} onChange={(e) => set('description', e.target.value)} /></div>
          <div className="lun-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div><label style={lbl}>Prix de base (FCFA) *</label><input required type="number" className="field" value={form.basePrice} onChange={(e) => set('basePrice', e.target.value)} placeholder="25000" /></div>
            <div><label style={lbl}>Note prix</label><input className="field" value={form.priceNote} onChange={(e) => set('priceNote', e.target.value)} placeholder="À partir de…" /></div>
          </div>
          <div className="lun-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label style={lbl}>Catégorie *</label>
              <select required className="field" style={{ cursor: 'pointer' }} value={form.category} onChange={(e) => set('category', e.target.value)}>
                <option value="">Sélectionner…</option>
                {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
            <div><label style={lbl}>Durée</label><input className="field" value={form.duration} onChange={(e) => set('duration', e.target.value)} placeholder="2h d'installation" /></div>
          </div>
          <div><label style={lbl}>Inclus (un par ligne)</label><textarea rows={4} className="field" style={{ resize: 'none' }} value={form.includes} onChange={(e) => set('includes', e.target.value)} placeholder={'20 bougies LED\nPétales de roses\nGuirlande 5m'} /></div>

          <div>
            <label style={lbl}>
              Options en supplément <span style={{ fontWeight: 400, color: 'var(--muted-2)' }}>— une par ligne, format «&nbsp;Nom | Prix&nbsp;»</span>
            </label>
            <textarea rows={3} className="field" style={{ resize: 'vertical' }} value={form.options} onChange={(e) => set('options', e.target.value)}
              placeholder={'Ours en peluche géant | 8000\nChocolats Ferrero Rocher | 7000\nPhotos souvenir | 15000'} />
            <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
              Facultatif. Ces options s’affichent sous « Options en supplément » sur la fiche du service. Laissez vide si aucune.
            </p>
          </div>

          {/* Photos du service (la 1re sert de photo principale) */}
          <div>
            <label style={lbl}>Photos <span style={{ fontWeight: 400, color: 'var(--muted-2)' }}>— la 1re sert de photo principale</span></label>
            {imageList.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                {imageList.map((url, i) => (
                  <div key={i} style={{ position: 'relative', width: 84, height: 84, borderRadius: 'var(--r-sm)', overflow: 'hidden', border: i === 0 ? '2px solid var(--coral)' : '1px solid var(--line-2)' }}>
                    <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button type="button" onClick={() => set('images', imageList.filter((_, j) => j !== i).join('\n'))} aria-label="Retirer"
                      style={{ position: 'absolute', top: 3, right: 3, width: 20, height: 20, borderRadius: '50%', background: 'rgba(0,0,0,.55)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="close" size={11} color="#fff" />
                    </button>
                    {i === 0 && <span style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'var(--coral)', color: '#fff', fontSize: 9, fontWeight: 800, textAlign: 'center', padding: '1px 0' }}>PRINCIPALE</span>}
                  </div>
                ))}
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => handleUpload(e.target.files)} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="btn btn-ghost btn-sm">
              {uploading ? 'Téléversement…' : imageList.length ? 'Ajouter d’autres photos' : 'Ajouter une photo'}
            </button>
            {uploadError && <p style={{ color: 'var(--coral)', fontSize: 12.5, marginTop: 6 }}>{uploadError}</p>}

            {/* Repli : coller des URLs d'images */}
            <details style={{ marginTop: 12 }}>
              <summary style={{ fontSize: 12.5, color: 'var(--muted)', cursor: 'pointer' }}>Ou coller des URLs d’images</summary>
              <textarea
                value={form.images}
                onChange={(e) => set('images', e.target.value)}
                className="field"
                rows={3}
                placeholder={'https://exemple.com/photo1.jpg\nhttps://exemple.com/photo2.jpg'}
                style={{ resize: 'vertical', fontFamily: 'var(--mono)', fontSize: 12.5, width: '100%', marginTop: 8 }}
              />
              {badImageUrls.length > 0 && (
                <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 'var(--r-sm)', background: '#fff4f4', border: '1px solid #f3c2c2', fontSize: 12.5, color: '#a12b2b', lineHeight: 1.5 }}>
                  <strong>Un lien collé n’est pas une image et ne s’affichera pas.</strong><br />
                  Un lien de page Facebook / Instagram est une page web, pas un fichier image. Faites clic droit sur l’image → « Copier l’adresse de l’image » (l’URL doit finir par <code>.jpg</code>, <code>.png</code> ou <code>.webp</code>), ou téléversez la photo ci-dessus.
                </div>
              )}
            </details>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" role="switch" aria-checked={form.isFeatured} aria-label="Service vedette"
              onClick={() => set('isFeatured', !form.isFeatured)}
              style={{ width: 42, height: 24, padding: 0, border: 'none', cursor: 'pointer', borderRadius: 'var(--r-pill)', position: 'relative', transition: 'background .15s', background: form.isFeatured ? 'var(--coral)' : 'var(--line)' }}>
              <span style={{ position: 'absolute', top: 3, left: form.isFeatured ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .15s', boxShadow: 'var(--sh-sm)' }} />
            </button>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: 'var(--ink)' }}><Icon name="star" size={14} color="var(--gold)" fill="var(--gold)" /> Service vedette</span>
          </div>
          <div style={{ display: 'flex', gap: 12, paddingTop: 4 }}>
            <button type="button" onClick={onClose} className="btn btn-ghost" style={{ flex: 1 }}>Annuler</button>
            <button type="submit" disabled={save.isPending} className="btn btn-primary" style={{ flex: 1, opacity: save.isPending ? .6 : 1 }}>
              {save.isPending ? 'Enregistrement…' : isEdit ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function AdminServices() {
  const qc = useQueryClient()
  const toast = useToastStore()
  const [searchParams] = useSearchParams()
  const [editing, setEditing] = useState<DecorationService | null | 'new'>(null)
  const [toArchive, setToArchive] = useState<DecorationService | null>(null)
  // Arrivée depuis la recherche globale admin (?q=...) : pré-remplit le filtre.
  const [search, setSearch] = useState(searchParams.get('q') ?? '')

  const { data: services, isLoading } = useQuery<DecorationService[]>({
    queryKey: ['admin-services'],
    queryFn: () => api.get<DecorationService[]>('/services').then((r) => r.data),
  })
  const { data: categories } = useQuery<Category[]>({
    queryKey: ['categories'],
    queryFn: () => api.get<Category[]>('/categories').then((r) => r.data),
  })

  const archive = useMutation({
    mutationFn: (id: string) => api.delete(`/services/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-services'] }); toast.success('Service archivé') },
  })

  const rows = (services ?? []).filter((s) =>
    !search || s.name.toLowerCase().includes(search.toLowerCase()),
  )
  const { page, setPage, totalPages, pageItems: pageRows, total } = useClientPaging(rows, 12)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, gap: 14 }}>
        <div>
          <div className="eyebrow">Catalogue</div>
          <h1 className="display" style={{ fontSize: 36, margin: '6px 0 0' }}>Services</h1>
        </div>
        <button onClick={() => setEditing('new')} className="btn btn-primary">
          <Icon name="plus" size={17} color="#fff" /> Nouveau service
        </button>
      </div>

      <div style={{ position: 'relative', maxWidth: 360, marginBottom: 18 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
        <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un service…" />
      </div>

      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>Chargement…</div>
      ) : rows.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>
          <Icon name="spark" size={40} color="var(--line)" style={{ margin: '0 auto 12px' }} />
          <div>Aucun service · <button onClick={() => setEditing('new')} style={{ color: 'var(--coral)', textDecoration: 'underline', cursor: 'pointer', background: 'none', border: 'none' }}>Créer le premier</button></div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 18 }}>
          {pageRows.map((s) => (
            <div key={s._id} className="card" style={{ overflow: 'hidden', boxShadow: 'var(--sh-sm)' }}>
              <div style={{ position: 'relative', aspectRatio: '4/3', background: 'var(--ivory-2)' }}>
                {s.images?.[0]
                  ? <img src={s.images[0]} alt={s.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <div className="ph ph-center" data-ph="Service" style={{ height: '100%' }} />}
                {s.isFeatured && (
                  <span style={{ position: 'absolute', top: 12, left: 12, background: 'var(--gold)', color: 'var(--night)', fontSize: 11.5, fontWeight: 800, padding: '5px 10px', borderRadius: 'var(--r-pill)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Icon name="star" size={10} color="var(--night)" fill="var(--night)" /> Vedette
                  </span>
                )}
              </div>
              <div style={{ padding: 16 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>{typeof s.category === 'object' ? s.category.name : ''}</div>
                <div className="serif" style={{ fontSize: 19, fontWeight: 600, marginBottom: 6 }}>{s.name}</div>
                <div className="display" style={{ fontSize: 20, color: 'var(--coral)', marginBottom: 14 }}>{s.basePrice.toLocaleString('fr-FR')} F</div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setEditing(s)} className="btn btn-ghost btn-sm" style={{ flex: 1 }}>
                    <Icon name="edit" size={13} /> Modifier
                  </button>
                  <button onClick={() => setToArchive(s)}
                    className="btn btn-ghost btn-sm lun-btn-icon" style={{ width: 42 }} title="Archiver">
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} onChange={setPage} total={total} pageSize={12} />

      {editing && (
        <ServiceForm service={editing === 'new' ? undefined : editing} categories={categories ?? []} onClose={() => setEditing(null)} />
      )}

      <ConfirmDialog
        open={!!toArchive}
        title="Archiver ce service ?"
        message={toArchive ? `« ${toArchive.name} » sera archivé et retiré de la boutique.` : undefined}
        confirmLabel="Archiver"
        danger
        onConfirm={() => { if (toArchive) { archive.mutate(toArchive._id); setToArchive(null) } }}
        onCancel={() => setToArchive(null)}
      />
    </div>
  )
}
