import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import localizedFormat from 'dayjs/plugin/localizedFormat'
import 'dayjs/locale/ru'
import 'dayjs/locale/en'
import { normalizeLanguage, resolveLanguage, type Language } from '../../shared/language'
import enUS from './locales/en-US'
import ruRU from './locales/ru-RU'

const resources = {
  'en-US': { translation: enUS },
  'ru-RU': { translation: ruRU }
}

const saved = localStorage.getItem('language')
const language = resolveLanguage(saved, navigator.language)
if (saved !== null && saved !== language) localStorage.setItem('language', language)

dayjs.extend(relativeTime)
dayjs.extend(localizedFormat)

function applyLanguage(lang: Language): void {
  document.documentElement.lang = lang
  dayjs.locale(lang === 'ru-RU' ? 'ru' : 'en')
}

applyLanguage(language)
i18n.on('languageChanged', (next) => applyLanguage(normalizeLanguage(next)))
i18n.use(initReactI18next).init({
  resources,
  lng: language,
  supportedLngs: Object.keys(resources),
  fallbackLng: 'en-US',
  // An empty string is a deliberate "no text" (en-US mainModeHint).
  returnEmptyString: true,
  interpolation: { escapeValue: false },
  react: { useSuspense: false }
})

// The main and tray windows can both remain open while the preference changes.
window.addEventListener('storage', (event) => {
  if (event.key === 'language') {
    void i18n.changeLanguage(resolveLanguage(event.newValue, navigator.language))
  }
})

window.electron.ipcRenderer.invoke('setLanguage', language)

export default i18n
