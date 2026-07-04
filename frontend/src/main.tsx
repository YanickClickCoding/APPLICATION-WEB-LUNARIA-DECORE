import { StrictMode, Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import './index.css'
import './styles/lunaria-tokens.css'
import './styles/pages.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60 * 5, retry: 1 },
  },
})

// Erreur de chunk manquant : survient quand un onglet ouvert sur une ANCIENNE
// version demande un fichier lazy supprimé par un nouveau déploiement. Le fix
// est simplement de recharger sur la nouvelle version.
function isStaleChunkError(error: Error): boolean {
  const msg = `${error?.message ?? ''}`
  return (
    /dynamically imported module/i.test(msg) ||
    /Failed to fetch/i.test(msg) ||
    /Loading chunk .* failed/i.test(msg) ||
    /Importing a module script failed/i.test(msg)
  )
}

// Error Boundary — évite la page blanche ; message générique en prod.
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null }
  static getDerivedStateFromError(error: Error) { return { error } }

  componentDidCatch(error: Error) {
    // Chunk périmé après un déploiement : on recharge une seule fois,
    // automatiquement (un garde-fou en sessionStorage évite la boucle infinie).
    if (isStaleChunkError(error) && !sessionStorage.getItem('lun-reloaded')) {
      sessionStorage.setItem('lun-reloaded', '1')
      window.location.reload()
    }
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
              onClick={() => { sessionStorage.removeItem('lun-reloaded'); window.location.reload() }}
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
      <BrowserRouter>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
)
