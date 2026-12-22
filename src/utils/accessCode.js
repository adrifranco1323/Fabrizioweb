// Códigos de acceso para propietarios (casas y cuentas compartidas).
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // sin 0/O/1/I para evitar confusiones
// 8 caracteres = 32^8 ≈ 1 billón de combinaciones (los códigos viejos de 6 siguen funcionando)
const CODE_LENGTH = 8

// Usa crypto.getRandomValues (no Math.random) para que los códigos no sean predecibles.
// 32 caracteres dividen 256 exactamente, así que el módulo no introduce sesgo.
export function generateAccessCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  return Array.from(bytes, byte => CODE_CHARS[byte % CODE_CHARS.length]).join('')
}
