import api from './api'

/** Couleur du catalogue réutilisable (palette LUNARIA). */
export interface BalloonColorRef {
  _id: string
  name: string
  hex: string
}

export const balloonColorsService = {
  /** Palette enregistrée (partagée entre tous les produits). */
  list: () => api.get<BalloonColorRef[]>('/balloon-colors'),

  /** Ajoute une couleur au catalogue (admin). */
  create: (data: { name: string; hex: string }) =>
    api.post<BalloonColorRef>('/balloon-colors', data),

  /** Retire une couleur du catalogue (admin). */
  remove: (id: string) => api.delete(`/balloon-colors/${id}`),
}
