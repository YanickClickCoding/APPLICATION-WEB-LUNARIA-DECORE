import { useId } from 'react'

interface PhoneInputProps {
  value: string
  onChange: (fullPhone: string) => void
  disabled?: boolean
  required?: boolean
  id?: string
}

/** Champ téléphone bénin : préfixe +229 fixe affiché, l'utilisateur ne saisit que ses chiffres. */
export default function PhoneInput({ value, onChange, disabled, required, id }: PhoneInputProps) {
  const autoId = useId()
  const inputId = id ?? autoId
  const local = value.startsWith('+229') ? value.slice(4).trimStart() : value

  const handleChange = (raw: string) => {
    const digits = raw.replace(/[^0-9\s]/g, '')
    onChange(digits ? `+229${digits}` : '')
  }

  return (
    <div className="lun-phone-field">
      <span className="lun-phone-prefix" aria-hidden>+229</span>
      <input
        id={inputId}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        required={required}
        disabled={disabled}
        value={local}
        onChange={(e) => handleChange(e.target.value)}
        className="field"
        placeholder="XX XX XX XX"
      />
    </div>
  )
}
