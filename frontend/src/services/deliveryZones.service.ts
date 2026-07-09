import api from './api'

/** Zone renvoyée par la recherche publique (avec tarif calculé). */
export interface DeliveryZoneQuote {
  _id: string
  name: string
  fee: number
  baseFee: number
  fuelCost: number
}

/** Zone complète (vue admin). */
export interface DeliveryZone {
  _id: string
  name: string
  aliases: string[]
  baseFee: number
  litersEstimate: number
  isActive: boolean
  order: number
  /** Tarif calculé, ajouté par le backend en vue admin. */
  fee?: number
  fuelCost?: number
}

export interface DeliverySettings {
  _id?: string
  key: string
  fuelPricePerLiter: number
  minFee: number
  maxFee: number
  roundStep: number
}

export const deliveryZonesService = {
  // ─── Public (checkout) ───────────────────────────────────────
  search: (q: string, limit = 8) =>
    api.get<DeliveryZoneQuote[]>('/delivery-zones/search', { params: { q, limit } }),

  quote: (id: string) =>
    api.get<DeliveryZoneQuote>(`/delivery-zones/quote/${id}`),

  getSettings: () => api.get<DeliverySettings>('/delivery-zones/settings'),

  // ─── Admin ───────────────────────────────────────────────────
  listAdmin: () => api.get<DeliveryZone[]>('/delivery-zones/admin'),

  create: (data: Partial<DeliveryZone>) =>
    api.post<DeliveryZone>('/delivery-zones', data),

  update: (id: string, data: Partial<DeliveryZone>) =>
    api.patch<DeliveryZone>(`/delivery-zones/${id}`, data),

  remove: (id: string) => api.delete(`/delivery-zones/${id}`),

  updateSettings: (data: Partial<DeliverySettings>) =>
    api.patch<DeliverySettings>('/delivery-zones/settings', data),

  /** (Ré)importe la grille par défaut (Cotonou/Calavi) — remplace tout. */
  seedDefaults: () =>
    api.post<{ created: number; removed: number; total: number }>(
      '/delivery-zones/seed-defaults',
    ),
}
