import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { parseYaml } from '../src/main/utils/yaml'
import {
  addProfileItem,
  changeCurrentProfile,
  getProfileConfig,
  removeProfileItem,
  setProfileConfig,
  setProfileStr,
  updateProfileItem
} from '../src/main/config/profile'

const { get, reload, patchAppConfig } = vi.hoisted(() => ({
  get: vi.fn(),
  reload: vi.fn(),
  patchAppConfig: vi.fn()
}))
let dir: string
vi.mock('axios', () => ({ default: { get } }))
vi.mock('electron', () => ({ ipcMain: { emit: vi.fn() } }))
vi.mock('../src/main/windowState', () => ({
  mainWindow: null,
  tray: null,
  customTrayWindow: null,
  showError: vi.fn()
}))
vi.mock('../src/main/utils/dirs', () => ({
  profileConfigPath: () => join(dir, 'profile.yaml'),
  profilePath: (id: string) => join(dir, id + '.yaml'),
  profileBasePath: (id: string) => join(dir, id + '.base.yaml'),
  profilePatchPath: (id: string) => join(dir, id + '.patch.json'),
  mihomoProfileWorkDir: (id: string) => join(dir, id),
  mihomoTestDir: () => dir,
  themesDir: () => dir
}))
vi.mock('../src/main/config/app', () => ({ getAppConfig: async () => ({}), patchAppConfig }))
vi.mock('../src/main/config/controledMihomo', () => ({}))
vi.mock('../src/main/core/manager', () => ({ waitForCoreStart: vi.fn(), testConfigFile: vi.fn() }))
vi.mock('../src/main/core/runtimeConfig', () => ({ getRuntimeConfig: vi.fn() }))
vi.mock('../src/main/core/mihomoApi', () => ({ mihomoHotReloadConfig: reload }))
vi.mock('../src/main/utils/userAgent', () => ({ getUserAgent: vi.fn() }))
vi.mock('../src/main/utils/deviceInfo', () => ({
  getHWID: vi.fn(),
  getDeviceOS: vi.fn(),
  getOSVersion: vi.fn(),
  getDeviceModel: vi.fn()
}))
vi.mock('../src/main/utils/i18n', () => ({ t: (key: string) => key }))

const remote = {
  id: 'remote',
  type: 'remote' as const,
  name: 'News',
  url: 'https://example.com/profile',
  customCss: 'existing.css'
}
const other = { id: 'other', type: 'local' as const, name: 'Local' }
const response = { data: 'rules: []', headers: {} }

function delayNextRequest() {
  const started = Promise.withResolvers<void>()
  const result = Promise.withResolvers<{ data: string; headers: Record<string, string> }>()
  get.mockImplementationOnce(() => {
    started.resolve()
    return result.promise
  })
  return { started: started.promise, finish: result.resolve }
}

beforeEach(async () => {
  vi.clearAllMocks()
  dir = await mkdtemp(join(tmpdir(), 'koala-profiles-'))
  await setProfileConfig({ current: remote.id, items: [remote, other] })
  await writeFile(join(dir, 'remote.yaml'), 'rules: [old]')
  await writeFile(join(dir, 'remote.base.yaml'), 'rules: [old]')
  await writeFile(join(dir, 'existing.css'), 'body {}')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

it('does not revive a removed profile, its files or theme after a delayed response', async () => {
  const request = delayNextRequest()
  const update = addProfileItem(remote)
  await request.started
  await removeProfileItem(remote.id)
  get.mockResolvedValueOnce({ data: 'body {background: red}' })
  request.finish({ ...response, headers: { 'custom-css': 'https://example.com/style.css' } })
  await update

  expect(await getProfileConfig(true)).toEqual({ current: other.id, items: [other] })
  expect((await readdir(dir)).sort()).toEqual(['existing.css', 'profile.yaml'])
  expect(await readFile(join(dir, 'existing.css'), 'utf8')).toBe('body {}')
  expect(reload).toHaveBeenCalledTimes(1)
  expect(patchAppConfig).not.toHaveBeenCalled()
})

it('ignores queued refreshes for a deleted profile and rejects stale selection and edits', async () => {
  await removeProfileItem(remote.id)
  await addProfileItem(remote)
  expect(get).not.toHaveBeenCalled()
  await expect(setProfileStr(remote.id, 'rules: []')).rejects.toThrow('Profile not found')
  await expect(changeCurrentProfile(remote.id)).rejects.toThrow('Profile not found')
  expect(await getProfileConfig(true)).toEqual({ current: other.id, items: [other] })
  expect((await readdir(dir)).sort()).toEqual(['existing.css', 'profile.yaml'])
})

it('discards a response if the user edited the subscription in the meantime', async () => {
  const request = delayNextRequest()
  const update = addProfileItem(remote)
  await request.started
  const edited = { ...remote, url: 'https://example.org/other' }
  await updateProfileItem(edited)
  request.finish(response)
  await update
  expect((await getProfileConfig(true)).items[0]).toEqual(edited)
  expect(await readFile(join(dir, 'remote.yaml'), 'utf8')).toBe('rules: [old]')
  expect(reload).not.toHaveBeenCalled()
})

it('persists a current refresh including CSS and ignores the older concurrent response', async () => {
  const request = delayNextRequest()
  const first = addProfileItem(remote)
  await request.started
  get.mockResolvedValueOnce({
    ...response,
    headers: { 'custom-css': 'https://example.com/style.css' }
  })
  get.mockResolvedValueOnce({ data: 'body {color: red}' })
  await addProfileItem(remote)
  request.finish({ data: 'rules: [outdated]', headers: {} })
  await first

  expect((await getProfileConfig(true)).items[0].customCss).toBe('existing.css')
  expect(await readFile(join(dir, 'existing.css'), 'utf8')).toContain('body {color: red}')
  expect(await readFile(join(dir, 'remote.yaml'), 'utf8')).toBe(response.data)
  expect(await readFile(join(dir, 'remote.base.yaml'), 'utf8')).toBe(response.data)
  expect(reload).toHaveBeenCalledTimes(1)
})

it('rechecks duplicate URLs after parallel imports before writing any files', async () => {
  const input = { id: '', type: 'remote' as const, url: 'https://example.org/new' }
  const request = delayNextRequest()
  const first = addProfileItem(input)
  await request.started
  get.mockResolvedValueOnce(response)
  await addProfileItem(input)
  request.finish(response)
  await expect(first).rejects.toThrow('error.duplicateProfile')
  const { current, items } = await getProfileConfig(true)
  expect(items).toHaveLength(3)
  expect(current).toBe(items[2].id)
  expect(items[2].url).toBe(input.url)
  expect((await readdir(dir)).filter((file) => file.endsWith('.base.yaml')).sort()).toEqual(
    [current + '.base.yaml', 'remote.base.yaml'].sort()
  )
})

it('imports a local file and preserves its contents through a settings update', async () => {
  const file = 'rules: [local]'
  await addProfileItem({ type: 'local', file, name: 'Imported' })
  const { current, items } = await getProfileConfig(true)
  const local = items.find((item) => item.id === current)!
  expect(local.name).toBe('Imported')
  await updateProfileItem({ ...local, name: 'Renamed' })
  expect(await readFile(join(dir, local.id + '.yaml'), 'utf8')).toBe(file)
  expect(get).not.toHaveBeenCalled()
})

it('applies edits saved while a subscription download is in progress', async () => {
  const request = delayNextRequest()
  const refresh = addProfileItem(remote)
  await request.started
  await setProfileStr(remote.id, 'rules: [old]\nmode: direct')
  request.finish({ data: 'rules: [new]', headers: {} })
  await refresh
  const updated = await readFile(join(dir, 'remote.yaml'), 'utf8')
  expect(parseYaml(updated)).toEqual({ rules: ['new'], mode: 'direct' })
  expect(await readFile(join(dir, 'remote.base.yaml'), 'utf8')).toBe('rules: [new]')
})
