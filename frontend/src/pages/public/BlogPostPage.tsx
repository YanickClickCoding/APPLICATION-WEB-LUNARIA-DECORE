import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import Icon from '@/components/ui/Icon'
import PlanCTA from '@/components/ui/PlanCTA'
import LoadingSpinner from '@/components/ui/LoadingSpinner'
import { blogService } from '@/services/blog.service'
import Seo from '@/components/seo/Seo'

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()

  const { data: post, isLoading } = useQuery({
    queryKey: ['blog-post', slug],
    queryFn: () => blogService.getBySlug(slug!).then((r) => r.data),
    enabled: !!slug,
  })

  if (isLoading) return <LoadingSpinner fullScreen />
  if (!post) return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center' }}>
        <p style={{ color: 'var(--muted)', marginBottom: 16 }}>Article introuvable.</p>
        <button onClick={() => navigate('/blog')} className="btn btn-ghost">Retour au blog</button>
      </div>
    </div>
  )

  return (
    <div>
      <Seo
        title={post.title}
        description={(post.excerpt || post.title).slice(0, 160)}
        path={`/blog/${slug}`}
        image={post.coverImage || undefined}
        type="article"
      />
      <div className="lun-gal-hero">
        <div className="glow" style={{ bottom: -120, left: -80, width: 460, height: 460, background: 'radial-gradient(circle, rgba(255,45,142,.20), transparent 62%)' }} />
        <div className="container lun-gal-hero-inner">
          <Link to="/blog" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'rgba(255,255,255,.75)', fontSize: 13.5, marginBottom: 18 }}>
            <Icon name="chevl" size={14} color="rgba(255,255,255,.75)" /> Retour au blog
          </Link>
          <div className="eyebrow" style={{ color: 'var(--gold-bright)' }}>{fmtDate(post.publishedAt)}</div>
          <h1 className="display lun-gal-h1">{post.title}</h1>
          {post.excerpt && <p className="lun-gal-sub">{post.excerpt}</p>}
        </div>
      </div>

      <div className="bg-ivory section">
        <div className="container-tight">
          {post.coverImage && (
            <img src={post.coverImage} alt={post.title} style={{ width: '100%', borderRadius: 'var(--r-md)', marginBottom: 32, boxShadow: 'var(--sh-md)' }} />
          )}
          <div className="lun-blog-content" style={{ fontFamily: 'var(--serif-editorial)', fontSize: 19, lineHeight: 1.75, color: 'var(--ink)', whiteSpace: 'pre-wrap' }}>
            {post.content}
          </div>
          {post.tags?.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 32, paddingTop: 24, borderTop: '1px solid var(--line)' }}>
              {post.tags.map((t) => (
                <span key={t} className="tag" style={{ background: 'var(--ivory-2)', color: 'var(--muted)' }}>#{t}</span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-coral lun-gal-cta">
        <h2 className="display lun-gal-cta-title">Envie de créer votre propre décor&nbsp;?</h2>
        <PlanCTA className="btn btn-lg" style={{ background: '#fff', color: 'var(--coral)', marginTop: 24 }}>
          Planifier ma décoration <Icon name="arrow" size={18} color="var(--coral)" />
        </PlanCTA>
      </div>
    </div>
  )
}
