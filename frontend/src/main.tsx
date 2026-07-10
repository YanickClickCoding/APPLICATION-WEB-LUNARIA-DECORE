import { StrictMode, Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { isStaleChunkError, reloadOnceForStaleChunk } from '@/utils/lazyWithRetry'
import './index.css'
import './styles/lunaria-tokens.css'
import './styles/pages.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, retry: 1 },
  },
})

// ─── Filet de sécurité global contre les chunks périmés ──────────────
// Trois couches attrapent la même panne (fichier lazy supprimé par un
// déploiement récent) à des moments différents, pour qu'AUCUN écran d'erreur
// brut n'atteigne l'utilisateur :
//   1. lazyWithRetry (dans App.tsx) — au moment de l'import de la page ;
//   2. vite:preloadError — quand Vite précharge un chunk et échoue ;
//   3. window 'error' / 'unhandledrejection' — filet ultime.
// Chaque couche délègue à reloadOnceForStaleChunk() qui recharge sur la version
// à jour, avec un garde-fou temporel anti-boucle.
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault() // empêche l'erreur non gérée par défaut
  reloadOnceForStaleChunk()
})
window.addEventListener('unhandledrejection', (e) => {
  if (isStaleChunkError(e.reason)) {
    e.preventDefault()
    reloadOnceForStaleChunk()
  }
})
window.addEventListener('error', (e) => {
  if (isStaleChunkError(e.error ?? e.message)) reloadOnceForStaleChunk()
})

// Error Boundary — évite la page blanche ; message générique en prod.
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null }
  static getDerivedStateFromError(error: Error) { return { error } }

  componentDidCatch(error: Error) {
    // Ultime recours si un chunk périmé remonte jusqu'ici : on recharge sur la
    // version à jour (le garde-fou temporel de reloadOnceForStaleChunk évite la
    // boucle infinie tout en autorisant une reprise à chaque déploiement).
    if (isStaleChunkError(error)) reloadOnceForStaleChunk()
  }

  render() {
    if (this.state.error) {
      const err = this.state.error as Error
      const isDev = import.meta.env.DEV
      return (
        <div style={{ background: 'radial-gradient(120% 120% at 50% 0%, #1a0e2e 0%, #0D0618 60%)', color: '#f5f0eb', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>
          <div style={{ maxWidth: '480px', width: '100%', textAlign: 'center' }}>
            {/* Logo de l'app (halo doux + respiration) — remplace l'ancienne étoile. */}
            <div style={{ position: 'relative', display: 'inline-flex', marginBottom: '1.6rem' }}>
              <span aria-hidden="true" style={{ position: 'absolute', inset: '-30%', borderRadius: '50%', background: 'radial-gradient(circle, rgba(201,169,110,.28) 0%, transparent 70%)', animation: 'lunGlow 2.6s ease-in-out infinite' }} />
              <picture>
                <source srcSet="/logo.webp" type="image/webp" />
                <img src="/logo.png" alt="LUNARIA" style={{ position: 'relative', width: '150px', height: 'auto', display: 'block', animation: 'lunBreathe 2.6s ease-in-out infinite' }} />
              </picture>
            </div>
            {/* Barre de progression indéterminée sous le logo. */}
            <div style={{ width: '160px', height: '3px', margin: '0 auto 1.6rem', borderRadius: '999px', background: 'rgba(245,240,235,.12)', overflow: 'hidden' }}>
              <div style={{ width: '40%', height: '100%', borderRadius: '999px', background: 'linear-gradient(90deg, transparent, #C9A96E, transparent)', animation: 'lunSweep 1.3s ease-in-out infinite' }} />
            </div>
            <p style={{ color: 'rgba(245,240,235,0.78)', lineHeight: 1.6, marginBottom: '1.6rem', fontSize: '.98rem' }}>
              Une erreur inattendue est survenue. Rechargez la page pour continuer&nbsp;;
              si le problème persiste, réessayez dans un moment.
            </p>
            <button
              onClick={() => { try { sessionStorage.removeItem('lun-stale-reload-at') } catch { /* noop */ }; window.location.reload() }}
              style={{ padding: '0.85rem 2.2rem', background: '#C9A96E', color: '#0D0618', border: 'none', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.95rem', boxShadow: '0 8px 24px rgba(201,169,110,.28)' }}
            >
              Recharger la page
            </button>
            {/* Détails techniques : uniquement en développement, jamais en prod. */}
            {isDev && (
              <pre style={{ marginTop: '1.5rem', background: '#160D2B', padding: '1rem', borderRadius: '12px', textAlign: 'left', overflow: 'auto', fontSize: '0.75rem', color: '#ff6b6b', whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontFamily: 'monospace' }}>
                {err.message}{'\n\n'}{err.stack}
              </pre>
            )}
          </div>
          <style>{`
            @keyframes lunBreathe { 0%,100% { transform: scale(1); opacity: .92 } 50% { transform: scale(1.06); opacity: 1 } }
            @keyframes lunGlow { 0%,100% { opacity: .5 } 50% { opacity: 1 } }
            @keyframes lunSweep { 0% { transform: translateX(-160%) } 100% { transform: translateX(420%) } }
          `}</style>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <HelmetProvider>
        <BrowserRouter>
          <QueryClientProvider client={queryClient}>
            <App />
          </QueryClientProvider>
        </BrowserRouter>
      </HelmetProvider>
    </ErrorBoundary>
  </StrictMode>
)
