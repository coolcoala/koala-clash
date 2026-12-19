import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The startup decision on Windows, with the real handover file and log in a temp folder. No task,
// service or prompt runs here.
let directory: string
const { execFile, config, admin, status, taskExists, runTask, deleteTask, init } = vi.hoisted(
  () => ({
    execFile: vi.fn(),
    config: vi.fn(),
    admin: vi.fn(),
    status: vi.fn(),
    taskExists: vi.fn(),
    runTask: vi.fn(),
    deleteTask: vi.fn(),
    init: vi.fn()
  })
)
vi.mock('child_process', () => ({ execFile }))
vi.mock('../src/main/config/app', () => ({ getAppConfig: config, patchAppConfig: vi.fn() }))
vi.mock('../src/main/utils/dirs', () => ({
  logPath: () => join(directory, 'test.log'),
  taskDir: () => directory
}))
vi.mock('../src/main/sys/misc', () => ({
  checkElevateTask: taskExists,
  runElevateTaskSync: runTask,
  deleteElevateTask: deleteTask
}))
vi.mock('../src/main/sys/autoRun', () => ({ syncAutoRun: async () => {} }))
vi.mock('../src/main/service/manager', () => ({
  serviceStatus: status,
  initService: init,
  installService: vi.fn(),
  startService: vi.fn()
}))

const handoverFile = (): string => join(directory, 'handover.txt')

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'koala-setup-'))
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' } }))
  vi.resetModules()
  config.mockResolvedValue({ corePermissionMode: 'service' })
  status.mockResolvedValue('need-init')
  taskExists.mockResolvedValue(true)
  admin.mockResolvedValue(false)
  init.mockResolvedValue(undefined)
})

afterEach(async () => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  await rm(directory, { recursive: true, force: true })
})

// The real elevation check for its own tests, a stand-in for the setup ones
async function loadSetup(): Promise<typeof import('../src/main/service/setup')> {
  vi.doMock('../src/main/utils/elevation', () => ({
    isRunningAsAdmin: admin,
    declineElevation: vi.fn()
  }))
  return import('../src/main/service/setup')
}

describe('the elevation check', () => {
  // whoami /groups /fo csv /nh, trimmed to the rows that tell the two tokens apart
  const filtered = [
    '"Все","Хорошо известная группа","S-1-1-0","Обязательная группа, Включены по умолчанию, Включенная группа"',
    '"BUILTIN\\Администраторы","Псевдоним","S-1-5-32-544","Группа, используемая только для запрета"',
    '"Обязательная метка\\Средний обязательный уровень","Метка","S-1-16-8192",""'
  ].join('\r\n')
  const elevated = [
    '"BUILTIN\\Administrators","Alias","S-1-5-32-544","Mandatory group, Enabled by default, Enabled group, Group owner"',
    '"Mandatory Label\\High Mandatory Level","Label","S-1-16-12288",""'
  ].join('\r\n')

  function whoamiPrints(stdout: string): void {
    execFile.mockImplementation((...args: unknown[]) => {
      const done = args.at(-1) as (error: Error | null, result: unknown) => void
      done(null, { stdout, stderr: '' })
    })
  }

  async function check(): Promise<boolean> {
    vi.doUnmock('../src/main/utils/elevation')
    const { isRunningAsAdmin } = await import('../src/main/utils/elevation')
    return isRunningAsAdmin()
  }

  it('finds the High label of an elevated token', async () => {
    whoamiPrints(elevated)
    expect(await check()).toBe(true)
    expect(execFile.mock.calls[0][0]).toMatch(/whoami\.exe$/)
  })

  it('is not fooled by the deny-only Administrators group of a filtered token', async () => {
    whoamiPrints(filtered)
    expect(await check()).toBe(false)
  })

  it('does not keep the answer of a check that did not run', async () => {
    execFile.mockImplementation((...args: unknown[]) => {
      ;(args.at(-1) as (error: Error) => void)(new Error('spawn whoami.exe ENOENT'))
    })
    vi.doUnmock('../src/main/utils/elevation')
    const { isRunningAsAdmin } = await import('../src/main/utils/elevation')
    expect(await isRunningAsAdmin()).toBe(false)
    whoamiPrints(elevated)
    expect(await isRunningAsAdmin()).toBe(true)
  })
})

describe('the handover to the elevation task', () => {
  it('happens once, even when the instance the task started is not elevated either', async () => {
    const first = await loadSetup()
    expect(await first.prepareService()).toBe(false)
    expect(runTask).toHaveBeenCalledTimes(1)
    expect(existsSync(handoverFile())).toBe(true)

    vi.resetModules()
    const second = await loadSetup()
    expect(await second.prepareService()).toBe(true)
    expect(runTask).toHaveBeenCalledTimes(1)
    expect(init).toHaveBeenCalledTimes(1)
    expect(existsSync(handoverFile())).toBe(false)

    const log = await readFile(join(directory, 'test.log'), 'utf8')
    expect(log).toContain('status need-init, not elevated\n')
    expect(log).toContain('handed over to the elevation task')
    expect(log).toContain('status need-init, not elevated, started by the elevation task')
  })

  it('is not held back by a file the task left long ago', async () => {
    await writeFile(handoverFile(), String(Date.now() - 10 * 60 * 1000))
    const { prepareService } = await loadSetup()
    expect(await prepareService()).toBe(false)
    expect(runTask).toHaveBeenCalledTimes(1)
  })

  it('leaves no file when the task does not run, and the setup goes on here', async () => {
    runTask.mockImplementation(() => {
      throw new Error('schtasks failed')
    })
    const { prepareService } = await loadSetup()
    expect(await prepareService()).toBe(true)
    expect(existsSync(handoverFile())).toBe(false)
    expect(init).toHaveBeenCalledTimes(1)
    expect(await readFile(join(directory, 'test.log'), 'utf8')).toContain(
      'elevation task failed, Error: schtasks failed'
    )
  })

  it('is not needed by an elevated instance, which sets up the service itself', async () => {
    admin.mockResolvedValue(true)
    const { prepareService } = await loadSetup()
    expect(await prepareService()).toBe(true)
    expect(runTask).not.toHaveBeenCalled()
    expect(init).toHaveBeenCalledTimes(1)
    expect(deleteTask).toHaveBeenCalledTimes(1)
  })

  it('leaves a running service and the log alone', async () => {
    status.mockResolvedValue('running')
    const { prepareService } = await loadSetup()
    expect(await prepareService()).toBe(true)
    expect(runTask).not.toHaveBeenCalled()
    expect(existsSync(join(directory, 'test.log'))).toBe(false)
  })
})
