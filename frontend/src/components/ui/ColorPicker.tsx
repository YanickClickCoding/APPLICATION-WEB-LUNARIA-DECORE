import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * Sélecteur de couleur reproduisant fidèlement la boîte « Couleurs » de Windows,
 * en modale, sans dépendance externe :
 * - grille « Couleurs de base » (48 cases),
 * - « Couleurs personnalisées » (16 cases, alimentées par le bouton dédié,
 *   persistées en localStorage),
 * - grand carré Teinte×Saturation glissable + barre verticale de Luminosité,
 * - aperçu « Couleur|Unie » + champs Teinte/Sat/Lum et Rouge/Vert/Bleu,
 * - boutons OK / Annuler.
 * `onValidate(hex)` est appelé au clic OK ; `onCancel` ferme sans changer.
 */

// ─── Conversions (HSL 0-240 façon Windows pour l'affichage, RGB 0-255) ──────
function clamp(n: number, min: number, max: number) { return Math.min(max, Math.max(min, n)) }

// h:0-360 s:0-1 l:0-1
function hslToRgb(h: number, s: number, l: number) {
  h = (h % 360 + 360) % 360
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  let r = 0, g = 0, b = 0
  if (h < 60) { r = c; g = x }
  else if (h < 120) { r = x; g = c }
  else if (h < 180) { g = c; b = x }
  else if (h < 240) { g = x; b = c }
  else if (h < 300) { r = x; b = c }
  else { r = c; b = x }
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) }
}
function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60; if (h < 0) h += 360
  }
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  return { h, s, l }
}
function rgbToHex(r: number, g: number, b: number) {
  const to2 = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0')
  return `#${to2(r)}${to2(g)}${to2(b)}`.toUpperCase()
}
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const int = parseInt(m[1], 16)
  return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 }
}
// Échelles Windows : Teinte 0-239, Sat 0-240, Lum 0-240.
const toWinHue = (h: number) => Math.round((h / 360) * 239)
const toWin240 = (x: number) => Math.round(x * 240)

// Grille « Couleurs de base » (48 cases, façon Windows).
const BASE_COLORS = [
  '#FF8080', '#FFFF80', '#80FF80', '#00FF80', '#80FFFF', '#0080FF', '#FF80C0', '#FF80FF',
  '#FF0000', '#FFFF00', '#80FF00', '#00FF40', '#00FFFF', '#0080C0', '#8080C0', '#FF00FF',
  '#804040', '#FF8040', '#00FF00', '#008080', '#004080', '#8080FF', '#800040', '#FF0080',
  '#800000', '#FF8000', '#008000', '#008040', '#0000FF', '#0000A0', '#800080', '#8000FF',
  '#400000', '#804000', '#004000', '#004040', '#000080', '#000040', '#400040', '#400080',
  '#000000', '#808000', '#808040', '#808080', '#408080', '#C0C0C0', '#400040', '#FFFFFF',
]

const CUSTOM_KEY = 'lun-custom-colors'

interface Props {
  value: string
  onValidate: (hex: string) => void
  onCancel: () => void
}

export default function ColorPicker({ value, onValidate, onCancel }: Props) {
  const rgb0 = hexToRgb(value) ?? { r: 32, g: 223, b: 152 }
  const hsl0 = rgbToHsl(rgb0.r, rgb0.g, rgb0.b)
  const [h, setH] = useState(hsl0.h)
  const [s, setS] = useState(hsl0.s)
  const [l, setL] = useState(hsl0.l)

  const [custom, setCustom] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]') } catch { return [] }
  })

  const boxRef = useRef<HTMLDivElement>(null)
  const lumRef = useRef<HTMLDivElement>(null)

  const rgb = useMemo(() => hslToRgb(h, s, l), [h, s, l])
  const hex = useMemo(() => rgbToHex(rgb.r, rgb.g, rgb.b), [rgb])

  const applyHex = useCallback((hx: string) => {
    const c = hexToRgb(hx); if (!c) return
    const nv = rgbToHsl(c.r, c.g, c.b); setH(nv.h); setS(nv.s); setL(nv.l)
  }, [])
  const applyRgb = (r: number, g: number, b: number) => {
    const nv = rgbToHsl(clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255))
    setH(nv.h); setS(nv.s); setL(nv.l)
  }

  // Carré : X = teinte (0-360), Y = saturation (haut=1, bas=0).
  const updateBox = useCallback((cx: number, cy: number) => {
    const el = boxRef.current; if (!el) return
    const r = el.getBoundingClientRect()
    setH(clamp((cx - r.left) / r.width, 0, 1) * 360)
    setS(1 - clamp((cy - r.top) / r.height, 0, 1))
  }, [])
  const startBox = (e: React.PointerEvent) => {
    e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    updateBox(e.clientX, e.clientY)
    const move = (ev: PointerEvent) => updateBox(ev.clientX, ev.clientY)
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  // Barre verticale : luminosité (haut=1, bas=0).
  const updateLum = useCallback((cy: number) => {
    const el = lumRef.current; if (!el) return
    const r = el.getBoundingClientRect()
    setL(1 - clamp((cy - r.top) / r.height, 0, 1))
  }, [])
  const startLum = (e: React.PointerEvent) => {
    e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    updateLum(e.clientY)
    const move = (ev: PointerEvent) => updateLum(ev.clientY)
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const addToCustom = () => {
    setCustom((prev) => {
      const next = [hex, ...prev.filter((c) => c !== hex)].slice(0, 16)
      localStorage.setItem(CUSTOM_KEY, JSON.stringify(next))
      return next
    })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const swatch = (c: string, key: string) => (
    <button key={key} type="button" onClick={() => applyHex(c)} aria-label={`Couleur ${c}`}
      style={{ width: 18, height: 18, background: c, cursor: 'pointer',
        border: hex === c.toUpperCase() ? '2px solid var(--ink)' : '1px solid #999' }} />
  )
  const emptyCell = (i: number) => (
    <div key={`e${i}`} style={{ width: 18, height: 18, background: '#fff', border: '1px solid #999' }} />
  )
  const numField = { width: 46, textAlign: 'center' as const, padding: '5px 4px', fontSize: 12.5 }
  const lbl = { fontSize: 12, color: 'var(--muted)' }

  // Dégradé du carré : bandes de teinte (X) + voile transparent→blanc (Y=sat).
  const hueBands = 'linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)'

  return (
    <div role="dialog" aria-modal="true" aria-label="Sélecteur de couleur"
      style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(43,20,36,.5)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div
        style={{ background: 'var(--paper)', borderRadius: 12, boxShadow: 'var(--sh-lg)', padding: 18, maxWidth: '100%', overflow: 'auto' }}>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
          {/* Colonne gauche : couleurs de base + personnalisées */}
          <div>
            <div style={{ ...lbl, marginBottom: 6 }}>Couleurs de base :</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 18px)', gap: 3 }}>
              {BASE_COLORS.map((c, i) => swatch(c, `b${i}`))}
            </div>
            <div style={{ ...lbl, margin: '14px 0 6px' }}>Couleurs personnalisées :</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 18px)', gap: 3 }}>
              {Array.from({ length: 16 }).map((_, i) => custom[i] ? swatch(custom[i], `c${i}`) : emptyCell(i))}
            </div>
          </div>

          {/* Colonne droite : carré teinte/sat + barre luminosité */}
          <div style={{ display: 'flex', gap: 10 }}>
            <div ref={boxRef} onPointerDown={startBox}
              style={{ position: 'relative', width: 240, height: 200, cursor: 'crosshair', border: '1px solid #999', touchAction: 'none',
                background: `linear-gradient(to top, #808080, transparent), linear-gradient(to bottom, transparent, #808080), ${hueBands}` }}>
              <div style={{ position: 'absolute', left: `${(h / 360) * 100}%`, top: `${(1 - s) * 100}%`, width: 10, height: 10, border: '1px solid #fff', boxShadow: '0 0 0 1px #000', transform: 'translate(-50%, -50%)', pointerEvents: 'none' }} />
            </div>
            <div ref={lumRef} onPointerDown={startLum}
              style={{ position: 'relative', width: 18, height: 200, cursor: 'ns-resize', border: '1px solid #999', touchAction: 'none',
                background: `linear-gradient(to bottom, ${rgbToHex(hslToRgb(h, s, 1).r, hslToRgb(h, s, 1).g, hslToRgb(h, s, 1).b)}, ${rgbToHex(hslToRgb(h, s, 0.5).r, hslToRgb(h, s, 0.5).g, hslToRgb(h, s, 0.5).b)}, #000)` }}>
              <div style={{ position: 'absolute', top: `${(1 - l) * 100}%`, left: -4, width: 0, height: 0, borderTop: '5px solid transparent', borderBottom: '5px solid transparent', borderLeft: '6px solid var(--ink)', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            </div>
          </div>
        </div>

        {/* Aperçu + champs TSL / RVB */}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 18, marginTop: 14, flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ width: 62, height: 46, background: hex, border: '1px solid #999' }} />
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>Couleur|Unie</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto auto auto auto', gap: '6px 10px', alignItems: 'center' }}>
            <span style={lbl}>Teinte :</span>
            <input className="field" style={numField} value={toWinHue(h)} onChange={(e) => setH(clamp(Number(e.target.value) || 0, 0, 239) / 239 * 360)} />
            <span style={lbl}>Rouge :</span>
            <input className="field" style={numField} value={rgb.r} onChange={(e) => applyRgb(Number(e.target.value) || 0, rgb.g, rgb.b)} />
            <span style={lbl}>Satur. :</span>
            <input className="field" style={numField} value={toWin240(s)} onChange={(e) => setS(clamp(Number(e.target.value) || 0, 0, 240) / 240)} />
            <span style={lbl}>Vert :</span>
            <input className="field" style={numField} value={rgb.g} onChange={(e) => applyRgb(rgb.r, Number(e.target.value) || 0, rgb.b)} />
            <span style={lbl}>Lum. :</span>
            <input className="field" style={numField} value={toWin240(l)} onChange={(e) => setL(clamp(Number(e.target.value) || 0, 0, 240) / 240)} />
            <span style={lbl}>Bleu :</span>
            <input className="field" style={numField} value={rgb.b} onChange={(e) => applyRgb(rgb.r, rgb.g, Number(e.target.value) || 0)} />
          </div>
        </div>

        {/* Boutons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => onValidate(hex)} className="btn btn-primary btn-sm" style={{ minWidth: 80 }}>OK</button>
          <button type="button" onClick={onCancel} className="btn btn-ghost btn-sm" style={{ minWidth: 80 }}>Annuler</button>
          <button type="button" onClick={addToCustom} className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }}>Ajouter aux couleurs personnalisées</button>
        </div>
      </div>
    </div>
  )
}
