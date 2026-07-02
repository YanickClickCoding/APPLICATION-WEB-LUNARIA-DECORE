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
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true
      const refreshToken = localStorage.getItem('refreshToken')
      if (refreshToken) {
        try {
          const { data } = await axios.post(`${baseURL}/auth/refresh`, { refreshToken })
          localStorage.setItem('accessToken', data.accessToken)
          original.headers.Authorization = `Bearer ${data.accessToken}`
          return api(original)
        } catch {
          localStorage.removeItem('accessToken')
          localStorage.removeItem('refreshToken')
          window.location.href = '/connexion'
        }
      }
    }
    return Promise.reject(error)
  }
)

export default api
