import { useEffect, useState } from 'react'

/**
 * Renvoie `value` mais seulement après `delay` ms sans changement. Sert aux
 * recherches serveur « au fur et à mesure de la frappe » : on évite d'envoyer
 * une requête à chaque caractère, tout en gardant une réactivité immédiate.
 */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}
