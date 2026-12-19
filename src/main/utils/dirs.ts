import { is } from '@electron-toolkit/utils'
import { existsSync, lstatSync, mkdirSync } from 'fs'
import { app } from 'electron'
import path from 'path'
import { getAppConfigSync } from '../config/app'
import { t } from './i18n'
import { dataDir } from './appPaths'
import { userScopedSocketPath } from './userScopedSocketPath'

export { appConfigPath, dataDir, exeDir, exePath, isPortable } from './appPaths'

export const homeDir = app.getPath('home')

export function taskDir(): string {
  const dir = path.join(app.getPath('userData'), 'tasks')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

export function resourcesDir(): string {
  if (is.dev) {
    return path.join(__dirname, '../../extra')
  } else {
    if (app.getAppPath().endsWith('asar')) {
      return process.resourcesPath
    } else {
      return path.join(app.getAppPath(), 'resources')
    }
  }
}

export function resourcesFilesDir(): string {
  return path.join(resourcesDir(), 'files')
}

export function themesDir(): string {
  return path.join(dataDir(), 'themes')
}

// Match the set-user-ID and set-group-ID flags previously read from ls -l.
export function hasCorePermission(mode: number): boolean {
  return (mode & 0o6000) !== 0
}

export function mihomoIpcPath(): string {
  if (process.platform === 'win32') {
    return '\\\\.\\pipe\\Koala-Clash\\mihomo'
  }
  // Fast User Switching keeps both sessions alive. Use the UI user's real UID,
  // including when the bundled core runs with elevated privileges.
  const uid = process.platform === 'darwin' ? process.getuid?.() : undefined
  const { core = 'mihomo' } = getAppConfigSync()
  try {
    if (hasCorePermission(lstatSync(mihomoCorePath(core)).mode)) {
      return userScopedSocketPath('koala-clash-mihomo-api', uid)
    }
  } catch {
    // The selected core may not be installed yet.
  }
  return userScopedSocketPath('koala-clash-mihomo-api-noperm', uid)
}

// The names the service is known by, from brand/brand.go in coolcoala/sparkle-service. They must
// match the bundled release (scripts/prepare.mjs) and are repeated in the installer scripts:
// build/nsis/installer.nsh, build/pkg-scripts, build/linux.
const SERVICE_BINARY = 'koala-clash-service'

export function serviceIpcPath(): string {
  if (process.platform === 'win32') {
    return '\\\\.\\pipe\\koala-clash\\service'
  }
  // In a directory only root can write to, so no one else can put a socket there first
  return process.platform === 'darwin'
    ? `/var/run/${SERVICE_BINARY}.sock`
    : `/run/${SERVICE_BINARY}.sock`
}

export function mihomoCoreDir(): string {
  return path.join(resourcesDir(), 'sidecar')
}

// Cores fetched at runtime, since the app's own resources are not writable without elevation
export function downloadedCoreDir(): string {
  return path.join(dataDir(), 'sidecar')
}

// A core the app ships with
export function bundledCorePath(core: AppConfig['core']): string {
  return path.join(mihomoCoreDir(), `${core}${process.platform === 'win32' ? '.exe' : ''}`)
}

export function mihomoCorePath(core: string): string {
  if (core === 'mihomo' || core === 'mihomo-alpha') {
    const bundledPath = bundledCorePath(core)
    // Builds ship the alpha core only on opt-in, otherwise the user downloads it
    if (core === 'mihomo-alpha' && !existsSync(bundledPath)) {
      return path.join(downloadedCoreDir(), path.basename(bundledPath))
    }
    return bundledPath
  }
  throw new Error(t('error.corePathError'))
}

export function installedCores(): AppConfig['core'][] {
  return (['mihomo', 'mihomo-alpha'] as const).filter((core) => existsSync(mihomoCorePath(core)))
}

export function servicePath(): string {
  const isWin = process.platform === 'win32'
  return path.join(resourcesFilesDir(), `${SERVICE_BINARY}${isWin ? '.exe' : ''}`)
}

export function controledMihomoConfigPath(): string {
  return path.join(dataDir(), 'mihomo.yaml')
}

export function profileConfigPath(): string {
  return path.join(dataDir(), 'profile.yaml')
}

export function profilesDir(): string {
  return path.join(dataDir(), 'profiles')
}

export function profilePath(id: string): string {
  return path.join(profilesDir(), `${id}.yaml`)
}

// A subscription as it was last downloaded, before the user's edits
export function profileBasePath(id: string): string {
  return path.join(profilesDir(), `${id}.base.yaml`)
}

// The user's edits of a subscription, laid over each new version of it
export function profilePatchPath(id: string): string {
  return path.join(profilesDir(), `${id}.patch.json`)
}

export function mihomoWorkDir(): string {
  return path.join(dataDir(), 'work')
}

export function mihomoProfileWorkDir(id: string | undefined): string {
  return path.join(mihomoWorkDir(), id || 'default')
}

export function mihomoTestDir(): string {
  return path.join(dataDir(), 'test')
}

export function mihomoWorkConfigPath(id: string | undefined): string {
  if (id === 'work') {
    return path.join(mihomoWorkDir(), 'config.yaml')
  } else {
    return path.join(mihomoProfileWorkDir(id), 'config.yaml')
  }
}

export function logDir(): string {
  return path.join(dataDir(), 'logs')
}

export function logPath(): string {
  const date = new Date()
  const name = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  return path.join(logDir(), `${name}.log`)
}

export function rulesDir(): string {
  return path.join(dataDir(), 'rules')
}

export function rulePath(id: string): string {
  return path.join(rulesDir(), `${id}.yaml`)
}
