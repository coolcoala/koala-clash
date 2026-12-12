import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import path from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultConfig } from '../src/main/utils/template'
import { parseYaml, stringifyYaml } from '../src/main/utils/yaml'

const { getPath } = vi.hoisted(() => ({ getPath: vi.fn() }))
vi.mock('electron', () => ({ app: { getPath } }))
vi.mock('fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof import('fs/promises')>()
  return { ...fs, rename: vi.fn(fs.rename) }
})

let dir: string
let file: string
let config: typeof import('../src/main/config/app')
const saved = { ...defaultConfig, silentStart: true, sysProxy: { enable: false } }

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'koala-settings-'))
  file = path.join(dir, 'config.yaml')
  getPath.mockImplementation((name: string) =>
    name === 'exe' ? path.join(dir, 'bin', 'koala') : dir
  )
  vi.resetModules()
  config = await import('../src/main/config/app')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

it.each([undefined, 'broken: [', 'sysProxy: null', 'sysProxy: []'])(
  'recovers valid backup when primary is %s, preserving it through the next save',
  async (primary) => {
    if (primary !== undefined) await writeFile(file, primary)
    const backup = stringifyYaml(saved)
    await writeFile(file + '.backup', backup)
    expect(config.getAppConfigSync()).toEqual(saved)
    expect(await config.getAppConfig()).toEqual(saved)
    await config.patchAppConfig({ maxLogDays: 15 })
    expect(await readFile(file + '.backup', 'utf8')).toBe(backup)
    expect(config.getAppConfigSync()).toEqual({ ...saved, maxLogDays: 15 })
  }
)

it('isolates defaults when neither file can be used', async () => {
  await writeFile(file, 'sysProxy: null')
  await writeFile(file + '.backup', 'ignored: true')
  const initial = await config.getAppConfig()
  expect(initial).toEqual(defaultConfig)
  initial.sysProxy.enable = false
  expect(config.getAppConfigSync().sysProxy.enable).toBe(true)
  expect((await config.getAppConfig(true)).sysProxy.enable).toBe(true)
})

it('initializes a first-run config before any reads and supports portable mode', async () => {
  const bin = path.join(dir, 'bin')
  await mkdir(path.join(bin, 'data'), { recursive: true })
  await writeFile(path.join(bin, 'PORTABLE'), '')
  await config.patchAppConfig({})
  const raw = await readFile(path.join(bin, 'data', 'config.yaml'), 'utf8')
  expect(parseYaml(raw)).toEqual(defaultConfig)
  await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('reports a failed save to its caller and applies the next queued patch to committed data', async () => {
  await writeFile(file, stringifyYaml(saved))
  const original = await config.getAppConfig()
  vi.mocked(rename).mockRejectedValueOnce(new Error('write failed'))
  const failed = config.patchAppConfig({ sysProxy: { enable: true } })
  const next = config.patchAppConfig({ maxLogDays: 30 })
  await expect(failed).rejects.toThrow('write failed')
  await next
  expect(original).toEqual(saved)
  expect(await config.getAppConfig()).toEqual({ ...saved, maxLogDays: 30 })
  expect(config.getAppConfigSync()).toEqual({ ...saved, maxLogDays: 30 })
  expect(parseYaml(await readFile(file + '.backup', 'utf8'))).toEqual(saved)
})

it('serializes forced reloads and patches without losing queued edits', async () => {
  await writeFile(file, stringifyYaml(saved))
  await config.getAppConfig()
  const first = config.patchAppConfig({ maxLogDays: 31 })
  const reload = config.getAppConfig(true)
  const second = config.patchAppConfig({ silentStart: false })
  await Promise.all([first, reload, second])
  expect((await reload).maxLogDays).toBe(31)
  expect(config.getAppConfigSync()).toEqual({ ...saved, maxLogDays: 31, silentStart: false })
})

it('keeps the existing file and cached settings when the primary cannot be replaced', async () => {
  await writeFile(file, stringifyYaml(saved))
  await writeFile(file + '.backup', stringifyYaml(defaultConfig))
  expect(await config.getAppConfig()).toEqual(saved)
  const fs = await vi.importActual<typeof import('fs/promises')>('fs/promises')
  vi.mocked(rename)
    .mockImplementationOnce(fs.rename)
    .mockRejectedValueOnce(new Error('replace failed'))
  await expect(config.patchAppConfig({ silentStart: false })).rejects.toThrow('replace failed')
  expect(await config.getAppConfig()).toEqual(saved)
  expect(parseYaml(await readFile(file, 'utf8'))).toEqual(saved)
  await expect(readFile(file + '.tmp')).rejects.toMatchObject({ code: 'ENOENT' })
})

it('checks the primary again before rotating a backup, even with a warm cache', async () => {
  const backup = stringifyYaml(defaultConfig)
  await writeFile(file + '.backup', backup)
  await writeFile(file, stringifyYaml(saved))
  await config.getAppConfig()
  await writeFile(file, 'partial: [')
  await config.patchAppConfig({ maxLogDays: 22 })
  expect(await readFile(file + '.backup', 'utf8')).toBe(backup)
  expect(config.getAppConfigSync()).toEqual({ ...saved, maxLogDays: 22 })
})
