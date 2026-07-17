import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { blogService } from '@/services/blog.service'
import { productsService } from '@/services/products.service'
import { useToastStore } from '@/stores/useToastStore'
import { isBadImageUrl } from '@/utils/isImageUrl'
import { useClientPaging } from '@/hooks/useClientPaging'
import Pagination from '@/components/admin/Pagination'
import type { BlogPost } from '@/types'

const lbl = { fontSize: 12.5, fontWeight: 600 as const, color: 'var(--muted)', marginBottom: 6, display: 'block' }

function PostForm({ post, onClose }: { post?: BlogPost; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToastStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const isEdit = !!post

  const [form, setForm] = useState({
    title: post?.title ?? '',
    excerpt: post?.excerpt ?? '',
    content: post?.content ?? '',
    coverImage: post?.coverImage ?? '',
    tags: post?.tags?.join(', ') ?? '',
    isPublished: post?.isPublished ?? false,
  })
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }))

  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setUploading(true)
    setUploadError(null)
    try {
      const { data } = await productsService.uploadImages([files[0]])
      if (data.urls?.[0]) set('coverImage', data.urls[0])
    } catch (e: any) {
      setUploadError(e?.response?.data?.message ?? e?.message ?? 'Échec du téléversement.')
    } finally {
      setUploading(false)
    }
  }

  const save = useMutation({
    mutationFn: () => {
      const body = {
        ...form,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      }
      return isEdit ? blogService.update(post!._id, body) : blogService.create(body)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-blog'] }); toast.success(isEdit ? 'Article modifié' : 'Article créé'); onClose() },
    onError: () => toast.error('Erreur', 'Enregistrement impossible'),
  })

  // Avertit si la couverture est un lien qui n'est PAS une image directe.
  const coverIsBadUrl = isBadImageUrl(form.coverImage)

  return (
    <div role="dialog" aria-modal="true" aria-label="Article de blog"
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(43,20,36,.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card" style={{ width: '100%', maxWidth: 640, maxHeight: '90vh', overflowY: 'auto', boxShadow: 'var(--sh-lg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 24px', borderBottom: '1px solid var(--line-2)', position: 'sticky', top: 0, background: 'var(--paper)', borderRadius: 'var(--r-md) var(--r-md) 0 0' }}>
          <h2 className="serif" style={{ fontSize: 24, fontWeight: 600 }}>{isEdit ? 'Modifier l’article' : 'Nouvel article'}</h2>
          <button onClick={onClose} aria-label="Fermer" style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', color: 'var(--muted)' }}><Icon name="close" size={20} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); save.mutate() }} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div><label style={lbl}>Titre *</label><input required className="field" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="5 idées pour une déco Saint-Valentin réussie" /></div>
          <div><label style={lbl}>Extrait</label><textarea rows={2} className="field" style={{ resize: 'none' }} value={form.excerpt} onChange={(e) => set('excerpt', e.target.value)} placeholder="Court résumé affiché dans la liste des articles" /></div>
          <div><label style={lbl}>Contenu *</label><textarea required rows={10} className="field" style={{ resize: 'vertical' }} value={form.content} onChange={(e) => set('content', e.target.value)} placeholder="Le texte complet de l'article…" /></div>

          <div>
            <label style={lbl}>Image de couverture</label>
            {form.coverImage && (
              <div style={{ position: 'relative', width: 160, height: 100, borderRadius: 'var(--r-sm)', overflow: 'hidden', marginBottom: 10 }}>
                <img src={form.coverImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <button type="button" onClick={() => set('coverImage', '')} aria-label="Retirer l'image"
                  style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,.55)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={12} color="#fff" />
                </button>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => handleUpload(e.target.files)} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="btn btn-ghost btn-sm">
              {uploading ? 'Téléversement…' : form.coverImage ? 'Changer l’image' : 'Ajouter une image'}
            </button>
            {uploadError && <p style={{ color: 'var(--coral)', fontSize: 12.5, marginTop: 6 }}>{uploadError}</p>}

            {/* Repli : coller un lien direct vers une image (comme sur les produits) */}
            <details style={{ marginTop: 12 }}>
              <summary style={{ fontSize: 12.5, color: 'var(--muted)', cursor: 'pointer' }}>Ou coller une URL d’image</summary>
              <input
                className="field"
                value={form.coverImage}
                onChange={(e) => set('coverImage', e.target.value.trim())}
                placeholder="https://exemple.com/photo.jpg"
                style={{ fontFamily: 'var(--mono)', fontSize: 12.5, marginTop: 8 }}
              />
              {coverIsBadUrl && (
                <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 'var(--r-sm)', background: '#fff4f4', border: '1px solid #f3c2c2', fontSize: 12.5, color: '#a12b2b', lineHeight: 1.5 }}>
                  <strong>Ce lien n’est pas une image et ne s’affichera pas.</strong><br />
                  Un lien de page Facebook / Instagram est une page web, pas un fichier image. Faites clic droit sur l’image → « Copier l’adresse de l’image » (l’URL doit finir par <code>.jpg</code>, <code>.png</code> ou <code>.webp</code>), ou téléversez la photo avec le bouton ci-dessus.
                </div>
              )}
            </details>
          </div>

          <div><label style={lbl}>Tags (séparés par une virgule)</label><input className="field" value={form.tags} onChange={(e) => set('tags', e.target.value)} placeholder="saint-valentin, tendances, bougies" /></div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" role="switch" aria-checked={form.isPublished} aria-label="Publier l'article"
              onClick={() => set('isPublished', !form.isPublished)}
              style={{ width: 42, height: 24, padding: 0, border: 'none', cursor: 'pointer', borderRadius: 'var(--r-pill)', position: 'relative', transition: 'background .15s', background: form.isPublished ? 'var(--coral)' : 'var(--line)' }}>
              <span style={{ position: 'absolute', top: 3, left: form.isPublished ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: '#fff', transition: 'left .15s', boxShadow: 'var(--sh-sm)' }} />
            </button>
            <span style={{ fontSize: 14, color: 'var(--ink)' }}>{form.isPublished ? 'Publié' : 'Brouillon'}</span>
          </div>

          <div style={{ display: 'flex', gap: 12, paddingTop: 4 }}>
            <button type="button" onClick={onClose} className="btn btn-ghost" style={{ flex: 1 }}>Annuler</button>
            <button type="submit" disabled={save.isPending || uploading} className="btn btn-primary" style={{ flex: 1, opacity: save.isPending ? .6 : 1 }}>
              {save.isPending ? 'Enregistrement…' : isEdit ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function AdminBlog() {
  const qc = useQueryClient()
  const toast = useToastStore()
  const [searchParams] = useSearchParams()
  const [editing, setEditing] = useState<BlogPost | null | 'new'>(null)
  const [toDelete, setToDelete] = useState<BlogPost | null>(null)
  // Arrivée depuis la recherche globale admin (?q=...) : pré-remplit le filtre.
  const [search, setSearch] = useState(searchParams.get('q') ?? '')

  const { data: posts, isLoading } = useQuery<BlogPost[]>({
    queryKey: ['admin-blog'],
    queryFn: () => blogService.getAllAdmin().then((r) => r.data),
  })

  const remove = useMutation({
    mutationFn: (id: string) => blogService.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-blog'] }); toast.success('Article supprimé') },
    onError: () => toast.error('Erreur', 'Suppression impossible'),
  })

  const rows = (posts ?? []).filter((p) =>
    !search || p.title.toLowerCase().includes(search.toLowerCase()),
  )
  const { page, setPage, totalPages, pageItems: pageRows, total } = useClientPaging(rows, 12)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, gap: 14 }}>
        <div>
          <div className="eyebrow">Contenu</div>
          <h1 className="display" style={{ fontSize: 36, margin: '6px 0 0' }}>Blog</h1>
        </div>
        <button onClick={() => setEditing('new')} className="btn btn-primary">
          <Icon name="plus" size={17} color="#fff" /> Nouvel article
        </button>
      </div>

      <div style={{ position: 'relative', maxWidth: 360, marginBottom: 18 }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'flex' }}><Icon name="search" size={16} color="var(--muted-2)" /></span>
        <input className="field" style={{ paddingLeft: 40 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un article…" />
      </div>

      {isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>Chargement…</div>
      ) : rows.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>
          <Icon name="edit" size={40} color="var(--line)" style={{ margin: '0 auto 12px' }} />
          <div>Aucun article · <button onClick={() => setEditing('new')} style={{ color: 'var(--coral)', textDecoration: 'underline', cursor: 'pointer', background: 'none', border: 'none' }}>Créer le premier</button></div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 18 }}>
          {pageRows.map((p) => (
            <div key={p._id} className="card" style={{ overflow: 'hidden', boxShadow: 'var(--sh-sm)' }}>
              <div style={{ position: 'relative', aspectRatio: '16/10', background: 'var(--ivory-2)' }}>
                {p.coverImage
                  ? <img src={p.coverImage} alt={p.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <div className="ph ph-center" data-ph="Article" style={{ height: '100%' }} />}
                <span style={{ position: 'absolute', top: 12, left: 12, background: p.isPublished ? '#3ec47a' : 'var(--muted)', color: '#fff', fontSize: 11.5, fontWeight: 800, padding: '5px 10px', borderRadius: 'var(--r-pill)' }}>
                  {p.isPublished ? 'Publié' : 'Brouillon'}
                </span>
              </div>
              <div style={{ padding: 16 }}>
                <div className="serif" style={{ fontSize: 17, fontWeight: 600, marginBottom: 6 }}>{p.title}</div>
                {p.excerpt && <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.excerpt}</p>}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setEditing(p)} className="btn btn-ghost btn-sm" style={{ flex: 1 }}>
                    <Icon name="edit" size={13} /> Modifier
                  </button>
                  <button onClick={() => setToDelete(p)}
                    className="btn btn-ghost btn-sm lun-btn-icon" style={{ width: 42 }} title="Supprimer">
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
        <PostForm post={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
      )}

      <ConfirmDialog
        open={!!toDelete}
        title="Supprimer cet article ?"
        message={toDelete ? `« ${toDelete.title} » sera définitivement supprimé.` : undefined}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => { if (toDelete) { remove.mutate(toDelete._id); setToDelete(null) } }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  )
}
