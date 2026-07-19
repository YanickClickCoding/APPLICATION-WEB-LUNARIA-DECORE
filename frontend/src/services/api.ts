import axios from 'axios'

// En dev, le proxy Vite redirige /api vers le backend local (voir vite.config.ts).
// En prod, VITE_API_URL doit pointer vers l'URL publique du backend (ex: Railway/Render).
const baseURL = `${import.meta.env.VITE_API_URL ?? ''}/api`

const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// ─── Rafraîchissement du token, à l'épreuve des requêtes concurrentes ───────
// Quand l'access token expire, plusieurs requêtes partent en 401 EN MÊME TEMPS
// (au chargement d'une page admin : catégories, produits, notifs, alertes…).
// Sans coordination, chacune lançait son propre /auth/refresh et certaines
// échouaient → « Unauthorized » aléatoire en local. On ne fait donc QU'UN SEUL
// refresh à la fois ; les autres requêtes attendent son résultat, puis rejouent.
let refreshingPromise: Promise<string> | null = null

async function refreshAccessToken(): Promise<string> {
  const refreshToken = localStorage.getItem('refreshToken')
  if (!refreshToken) throw new Error('no refresh token')
  const { data } = await axios.post(`${baseURL}/auth/refresh`, { refreshToken })
  localStorage.setItem('accessToken', data.accessToken)
  return data.accessToken as string
}

function forceLogout() {
  localStorage.removeItem('accessToken')
  localStorage.removeItem('refreshToken')
  // Évite les redirections en boucle si on est déjà sur la page de connexion.
  if (!window.location.pathname.startsWith('/connexion')) {
    window.location.href = '/connexion'
  }
}

api.interceptors.response.use(
  (res) => {
    // Garde-fou : si le backend est absent, le rewrite SPA de Vercel renvoie
    // le HTML de index.html en 200. On refuse ce cas — sinon des pages qui
    // attendent du JSON (listes) recevraient une string HTML et planteraient
    // sur .map()/.slice(). On le traite comme une erreur réseau explicite.
    const ct = String(res.headers?.['content-type'] ?? '')
    if (typeof res.data === 'string' && ct.includes('text/html')) {
      return Promise.reject(new Error('API indisponible (réponse non-JSON)'))
    }
    return res
  },
  async (error) => {
    const original = error.config
    // On ne tente le refresh que sur un vrai 401, une seule fois par requête, et
    // jamais pour la requête de refresh elle-même (sinon boucle).
    const isRefreshCall = String(original?.url ?? '').includes('/auth/refresh')
    if (error.response?.status === 401 && original && !original._retry && !isRefreshCall) {
      original._retry = true
      if (!localStorage.getItem('refreshToken')) {
        return Promise.reject(error)
      }
      try {
        // Un seul refresh partagé par toutes les requêtes 401 concurrentes.
        if (!refreshingPromise) {
          refreshingPromise = refreshAccessToken().finally(() => {
            refreshingPromise = null
          })
        }
        const newToken = await refreshingPromise
        original.headers.Authorization = `Bearer ${newToken}`
        return api(original)
      } catch {
        forceLogout()
        return Promise.reject(error)
      }
    }
    return Promise.reject(error)
  },
)

export default api
