import { afterEach, expect, it, vi } from 'vitest'
import { setLanguage, t } from '../src/main/utils/i18n'
import { resolveLanguage } from '../src/shared/language'

afterEach(() => {
  vi.unstubAllGlobals()
  setLanguage('en-US')
})

it('chooses the system language only when no preference is saved', () => {
  expect(resolveLanguage(null, 'ru')).toBe('ru-RU')
  expect(resolveLanguage(null, 'ru-KZ')).toBe('ru-RU')
  expect(resolveLanguage(null, 'fr-FR')).toBe('en-US')
  expect(resolveLanguage('en-US', 'ru-RU')).toBe('en-US')
  expect(resolveLanguage('ru-RU', 'en-US')).toBe('ru-RU')
  expect(resolveLanguage('unsupported', 'ru-RU')).toBe('en-US')
})

it('resets native menus to English when an unsupported locale follows Russian', () => {
  setLanguage('ru-RU')
  expect(t('tray.showWindow')).toBe('Показать окно')
  setLanguage('unsupported')
  expect(t('tray.showWindow')).toBe('Show window')
})

it('migrates a retired locale and keeps dates and the document language in sync', async () => {
  const invoke = vi.fn()
  const setItem = vi.fn()
  const root = { lang: '' }
  const window = Object.assign(new EventTarget(), { electron: { ipcRenderer: { invoke } } })
  vi.stubGlobal('localStorage', { getItem: () => 'zh-CN', setItem })
  vi.stubGlobal('navigator', { language: 'ru-RU' })
  vi.stubGlobal('document', { documentElement: root })
  vi.stubGlobal('window', window)
  const { default: i18n } = await import('../src/renderer/src/i18n')
  const { default: dayjs } = await import('dayjs')
  expect(Object.keys(i18n.options.resources ?? {})).toEqual(['en-US', 'ru-RU'])
  expect(setItem).toHaveBeenCalledWith('language', 'en-US')
  expect(invoke).toHaveBeenCalledWith('setLanguage', 'en-US')
  expect(i18n.t('sider.home')).toBe('Home')
  expect(root.lang).toBe('en-US')
  expect(dayjs.locale()).toBe('en')

  window.dispatchEvent(Object.assign(new Event('storage'), { key: 'language', newValue: 'ru-RU' }))
  expect(root.lang).toBe('ru-RU')
  expect(dayjs.locale()).toBe('ru')
  expect(i18n.t('languages.native.ruRU')).toBe('Русский')
})
