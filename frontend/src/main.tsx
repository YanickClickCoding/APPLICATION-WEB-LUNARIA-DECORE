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
        <div style={{ background: '#0D0618', color: '#f5f0eb', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>
          <div style={{ maxWidth: '520px', width: '100%', textAlign: 'center' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>✨</div>
            <h1 style={{ color: '#C9A96E', fontSize: '1.4rem', marginBottom: '0.75rem' }}>Un instant…</h1>
            <p style={{ color: 'rgba(245,240,235,0.75)', lineHeight: 1.6, marginBottom: '1.5rem' }}>
              Une erreur inattendue est survenue. Rechargez la page pour continuer.
              Si le problème persiste, réessayez dans un moment.
            </p>
            <button
              onClick={() => { try { sessionStorage.removeItem('lun-stale-reload-at') } catch { /* noop */ }; window.location.reload() }}
              style={{ padding: '0.8rem 2rem', background: '#C9A96E', color: '#0D0618', border: 'none', borderRadius: '999px', cursor: 'pointer', fontWeight: 700, fontSize: '0.95rem' }}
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
