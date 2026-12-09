import * as isIp from 'is-ip'
import { t } from 'i18next'

export type ValidationResult = { ok: boolean; error?: string }

export const isIPv4 = (ip: string): ValidationResult => {
  if (!ip) return { ok: false, error: t('common.ipAddressCannotBeEmpty') }
  try {
    return isIp.isIPv4(ip) ? { ok: true } : { ok: false, error: t('common.invalidIPv4') }
  } catch (e) {
    return { ok: false, error: t('validation.errorParsingIpAddress') }
  }
}

export const isIPv6 = (ip: string): ValidationResult => {
  if (!ip) return { ok: false, error: t('common.ipAddressCannotBeEmpty') }
  try {
    return isIp.isIPv6(ip) ? { ok: true } : { ok: false, error: t('common.invalidIPv6') }
  } catch (e) {
    return { ok: false, error: t('validation.errorParsingIpAddress') }
  }
}

export const isValidPort = (s: string): ValidationResult => {
  if (!/^\d+$/.test(s)) return { ok: false, error: t('common.invalidPort') }
  const p = Number(s)
  return p >= 1 && p <= 65535 ? { ok: true } : { ok: false, error: t('common.portRange') }
}

export const isValidListenAddress = (s: string | undefined): ValidationResult => {
  if (!s || s.trim() === '') return { ok: true }
  const v = s.trim()
  if (v.startsWith(':')) {
    return isValidPort(v.slice(1))
  }
  const idx = v.lastIndexOf(':')
  if (idx === -1) return { ok: false, error: t('validation.missingPort') }
  const host = v.slice(0, idx)
  const port = v.slice(idx + 1)
  if (!isValidPort(port).ok) return { ok: false, error: t('validation.invalidPortNumber') }
  if (host.startsWith('[') && host.endsWith(']')) {
    const inner = host.slice(1, -1)
    return isIPv6(inner)
  }
  if (/^[0-9a-zA-Z-.]+$/.test(host)) {
    if (/^[0-9.]+$/.test(host)) {
      return isIPv4(host)
    }
    return /^[a-zA-Z0-9-.]+$/.test(host)
      ? { ok: true }
      : { ok: false, error: t('validation.invalidHostnameChars') }
  }
  return { ok: false, error: t('validation.invalidHostnameChars') }
}

// a subscription link: http or https only
export const isHttpUrl = (url: string): boolean => {
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}
