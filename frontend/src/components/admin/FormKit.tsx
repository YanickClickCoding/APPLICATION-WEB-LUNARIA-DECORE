import type { ReactNode } from 'react'
import '@/styles/admin-form.css'

/**
 * Briques des formulaires du back-office (fenêtre produit d'abord) :
 * sections titrées soulignées, libellés en capitales avec aide discrète à
 * droite, grille deux colonnes, cases d'option sur toute la ligne, encart
 * d'état. Une seule source pour un rendu homogène — styles dans
 * styles/admin-form.css, aux couleurs LUNARIA.
 */

/** Section titrée. `note` (ou `action`) s'aligne à droite du titre. */
export function Section({ title, note, action, children }: { title: ReactNode; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="pf-section">
      <h3 className="pf-section-title">
        <span>{title}</span>
        {action ?? (note ? <small>{note}</small> : null)}
      </h3>
      {children}
    </section>
  )
}

/** Grille deux colonnes (une seule sur petit écran). `.pf-wide` = toute la largeur. */
export function Grid({ children }: { children: ReactNode }) {
  return <div className="pf-grid">{children}</div>
}

/** Champ libellé : nom en capitales, aide discrète à droite, contrôle en dessous. */
export function Champ({ id, label, aide, wide, children }: { id?: string; label: string; aide?: ReactNode; wide?: boolean; children: ReactNode }) {
  const Label = id ? 'label' : 'span'
  return (
    <div className={wide ? 'pf-field pf-wide' : 'pf-field'}>
      <Label className="pf-label" {...(id ? { htmlFor: id } : {})}>
        {label}
        {aide ? <span>{aide}</span> : null}
      </Label>
      {children}
    </div>
  )
}

/** Valeur en lecture seule au format d'un champ (ex. type du produit). */
export function ReadOnly({ id, value, note }: { id?: string; value: ReactNode; note?: string }) {
  return (
    <div id={id} className="field pf-readonly" aria-readonly="true">
      <span>{value}</span>
      {note ? <em>{note}</em> : null}
    </div>
  )
}

/** Case à cocher sur toute la ligne, avec libellé et explication. */
export function CheckRow({ id, checked, onChange, label, hint }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className={checked ? 'pf-check is-checked' : 'pf-check'} htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <strong>{label}</strong>
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  )
}

/** Encart d'état (attention, succès, neutre, danger). */
export function StatusPanel({ title, children, tone = 'warning', action }: { title: ReactNode; children?: ReactNode; tone?: 'warning' | 'success' | 'neutral' | 'danger'; action?: ReactNode }) {
  return (
    <div className={`pf-status is-${tone}`}>
      <div style={{ flex: 1 }}>
        <strong>{title}</strong>
        {children ? <p>{children}</p> : null}
      </div>
      {action}
    </div>
  )
}

/** Erreur affichée en tête de fenêtre. */
export function FormAlert({ message }: { message: string | null | undefined }) {
  if (!message) return null
  return (
    <div className="pf-alert" role="alert">
      {message}
    </div>
  )
}

