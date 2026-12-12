export type Language = 'en-US' | 'ru-RU'

export function normalizeLanguage(value: string | undefined): Language {
  return value === 'ru-RU' ? 'ru-RU' : 'en-US'
}

// Respect a stored preference even when the OS uses a different language.
// Only first-time users inherit their system locale.
export function resolveLanguage(saved: string | null, system: string): Language {
  if (saved !== null) return normalizeLanguage(saved)
  return /^ru(?:[-_]|$)/i.test(system) ? 'ru-RU' : 'en-US'
}
