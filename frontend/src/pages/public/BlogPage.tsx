import { useNavigate } from 'react-router-dom'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { useState } from 'react'
import Icon from '@/components/ui/Icon'
import { blogService } from '@/services/blog.service'
import { paginationRange } from '@/utils/pagination'
import Seo from '@/components/seo/Seo'

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''

export default function BlogPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['blog-posts', page],
    queryFn: () => blogService.getAll({ page, limit: 9 }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })

  const posts = Array.isArray(data?.data) ? data.data : []
  const totalPages = typeof data?.totalPages === 'number' ? data.totalPages : 1

  return (
    <div>
      <Seo
        title="Blog & inspirations"
        description="Idées, tendances et conseils déco pour vos mariages, anniversaires et événements. Le blog de LUNARIA Décoration à Cotonou."
        path="/blog"
      />
      {/* Hero */}
      <div className="lun-gal-hero">
        <div className="glow" style={{ bottom: -120, left: -80, width: 460, height: 460, background: 'radial-gradient(circle, rgba(255,45,142,.20), transparent 62%)' }} />
        <div className="container lun-gal-hero-inner">
          <div className="eyebrow" style={{ color: 'var(--gold-bright)' }}>Inspirations &amp; conseils</div>
          <h1 className="display lun-gal-h1">Le Blog</h1>
          <p className="lun-gal-sub">
            Idées déco, tendances et coulisses de nos plus belles réalisations.
          </p>
        </div>
      </div>

      <div className="bg-ivory section">
        <div className="container">
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--muted)' }}>Chargement…</div>
          ) : posts.length === 0 ? (
            <div className="container-tight">
              <div className="card" style={{ padding: 56, textAlign: 'center', maxWidth: 620, margin: '0 auto' }}>
                <span style={{ display: 'inline-flex', width: 64, height: 64, borderRadius: '50%', background: 'var(--night)', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
                  <Icon name="edit" size={26} color="#fff" />
                </span>
                <h2 className="serif" style={{ fontSize: 26, fontWeight: 600, marginBottom: 10 }}>Bientôt disponible</h2>
                <p style={{ color: 'var(--muted)', lineHeight: 1.7, marginBottom: 24 }}>
                  Nous préparons des articles pleins d’idées pour sublimer vos événements :
                  palettes de couleurs, thèmes de saison, et nos conseils d’experts.
                  En attendant, explorez nos réalisations et notre boutique.
                </p>
                <div className="lun-cta-actions" style={{ marginTop: 0 }}>
                  <button onClick={() => navigate('/galerie')} className="btn btn-primary">Voir nos réalisations <Icon name="arrow" size={16} color="#fff" /></button>
                  <button onClick={() => navigate('/catalogue')} className="btn btn-ghost">Parcourir la boutique</button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-3" style={{ gap: 22, paddingBottom: 40 }}>
                {posts.map((post) => (
                  <div key={post._id} onClick={() => navigate(`/blog/${post.slug}`)} className="card lun-feat-card">
                    <div className="lun-feat-media">
                      {post.coverImage
                        ? <img src={post.coverImage} alt={post.title} />
                        : <div className="ph ph-center" data-ph="Article" style={{ height: '100%' }} />}
                    </div>
                    <div className="lun-feat-body">
                      <div className="lun-feat-cat">{fmtDate(post.publishedAt)}</div>
                      <div className="serif lun-feat-name" style={{ marginTop: 6 }}>{post.title}</div>
                      {post.excerpt && <p style={{ color: 'var(--muted)', marginTop: 10, lineHeight: 1.6, fontSize: 14.5, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{post.excerpt}</p>}
                    </div>
                  </div>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="lun-pager">
                  <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className="chip" style={{ padding: 10 }}><Icon name="chevl" size={16} /></button>
                  {paginationRange(page, totalPages).map((n, i) =>
                    n === '…'
                      ? <span key={`e${i}`} className="lun-pager-ellipsis">…</span>
                      : <button key={n} onClick={() => setPage(n)} className={`chip ${n === page ? 'chip-active' : ''}`}>{n}</button>,
                  )}
                  <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="chip" style={{ padding: 10 }}><Icon name="chevr" size={16} /></button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
