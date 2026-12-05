import api from './api'
import type { AuthTokens, LoginDto, RegisterDto, User } from '@/types'

export const authService = {
  // Le compte est actif immédiatement ; la sécurisation se fait via la 2FA
  // (Google Authenticator), proposée juste après l'inscription.
  register: (dto: RegisterDto) =>
    api.post<{ user: User; tokens: AuthTokens }>('/auth/register', dto),

  login: (dto: LoginDto) =>
    api.post<{ user: User; tokens: AuthTokens } | { requiresTwoFactor: true }>('/auth/login', dto),

  me: () => api.get<User>('/auth/me'),

  // ── Commande sans compte ───────────────────────────────────────────────
  // Crée un compte invité (nom + téléphone) et ouvre sa session.
  guest: (dto: { firstName: string; lastName: string; phone: string }) =>
    api.post<{ user: User; tokens: AuthTokens }>('/auth/guest', dto),

  // Invité → compte complet (email + mot de passe), commandes conservées.
  completeGuest: (dto: { email: string; password: string }) =>
    api.post<{ user: User }>('/auth/guest/complete', dto),

  logout: () => api.post('/auth/logout'),

  // ── Double authentification (Google Authenticator / TOTP) ──────────────
  setupTwoFactor: () =>
    api.post<{ secret: string; qrCodeDataUrl: string }>('/auth/2fa/setup'),

  confirmTwoFactor: (code: string) =>
    api.post<{ message: string }>('/auth/2fa/confirm', { code }),

  disableTwoFactor: (code: string) =>
    api.post<{ message: string }>('/auth/2fa/disable', { code }),

  // ── Mot de passe oublié (via 2FA) ──────────────────────────────────────
  // Étape 1 : email + code Authenticator → jeton de reset (comptes avec 2FA).
  forgotPasswordVerify: (email: string, code: string) =>
    api.post<{ resetToken: string }>('/auth/forgot-password/verify', { email, code }),

  // Étape 2 : jeton + nouveau mot de passe.
  resetPassword: (resetToken: string, newPassword: string) =>
    api.post<{ message: string }>('/auth/reset-password', { resetToken, newPassword }),
}
