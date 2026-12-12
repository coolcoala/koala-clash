import { execFile, execSync, spawn } from 'child_process'
import { app, dialog, nativeTheme, shell } from 'electron'
import { readFile } from 'fs/promises'
import path from 'path'
import { promisify } from 'util'
import {
  dataDir,
  exePath,
  mihomoCorePath,
  profilePath,
  resourcesDir,
  resourcesFilesDir,
  taskDir
} from '../utils/dirs'
import { copyFileSync, writeFileSync } from 'fs'
import { t } from '../utils/i18n'
import { execWithElevation } from '../utils/elevation'
import { getAppConfig } from '../config/app'
import { isServiceUnavailableError, setupFirewall as setupServiceFirewall } from '../service/api'

export function getFilePath(ext: string[]): string[] | undefined {
  return dialog.showOpenDialogSync({
    title: t('dialog.selectFile'),
    filters: [{ name: ext.map((e) => e.toUpperCase()).join(', '), extensions: ext }],
    properties: ['openFile']
  })
}

export async function readTextFile(filePath: string): Promise<string> {
  return await readFile(filePath, 'utf8')
}

export function openFile(id: string): void {
  shell.openPath(profilePath(id))
}

export async function openUWPTool(): Promise<void> {
  const execFilePromise = promisify(execFile)
  const uwpToolPath = path.join(resourcesDir(), 'files', 'enableLoopback.exe')
  await execFilePromise(uwpToolPath)
}

export async function setupFirewall(): Promise<void> {
  if (process.platform !== 'win32') return
  const appName = app.getName()
  // The service needs no prompt for it
  const { corePermissionMode = 'elevated' } = await getAppConfig()
  if (corePermissionMode === 'service') {
    try {
      await setupServiceFirewall(appName)
      return
    } catch (error) {
      if (!isServiceUnavailableError(error)) throw error
    }
  }
  const script = `
  $rules = @("mihomo", "mihomo-alpha", "${appName}", "Sparkle", "Mihomo Party")
  foreach ($rule in $rules) {
    if (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue) {
      Remove-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue
    }
  }
  $ErrorActionPreference = 'Stop'
  New-NetFirewallRule -DisplayName "mihomo" -Direction Inbound -Action Allow -Program "${mihomoCorePath('mihomo')}" -Enabled True -Profile Any
  New-NetFirewallRule -DisplayName "mihomo-alpha" -Direction Inbound -Action Allow -Program "${mihomoCorePath('mihomo-alpha')}" -Enabled True -Profile Any
  New-NetFirewallRule -DisplayName "${appName}" -Direction Inbound -Action Allow -Program "${exePath()}" -Enabled True -Profile Any
  `
  // Firewall rules take admin rights, which an app running with the service does not have. Encoded,
  // the script survives being passed on through Start-Process.
  await execWithElevation('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-EncodedCommand',
    Buffer.from(script, 'utf16le').toString('base64')
  ])
}

export function setNativeTheme(theme: 'system' | 'light' | 'dark'): void {
  nativeTheme.themeSource = theme
}

const elevateTaskXml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers />
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>Parallel</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>false</AllowHardTerminate>
    <StartWhenAvailable>false</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings>
      <StopOnIdleEnd>false</StopOnIdleEnd>
      <RestartOnIdle>false</RestartOnIdle>
    </IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>3</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>"${path.join(taskDir(), `koala-clash-run.exe`)}"</Command>
      <Arguments>"${exePath()}"</Arguments>
    </Exec>
  </Actions>
</Task>
`

// Both scheduled tasks run this copy, so an app update reaches the launcher only through it
export function syncTaskLauncherSync(): void {
  copyFileSync(
    path.join(resourcesFilesDir(), 'koala-clash-run.exe'),
    path.join(taskDir(), 'koala-clash-run.exe')
  )
}

export function createElevateTaskSync(): void {
  const taskFilePath = path.join(taskDir(), `koala-clash-run.xml`)
  writeFileSync(taskFilePath, Buffer.from(`\ufeff${elevateTaskXml}`, 'utf-16le'))
  execSync(
    `%SystemRoot%\\System32\\schtasks.exe /create /tn "koala-clash-run" /xml "${taskFilePath}" /f`
  )
}

// Starts the app elevated through the task, passing on this run's arguments; the caller quits
export function runElevateTaskSync(): void {
  const args = process.argv.slice(1)
  writeFileSync(path.join(taskDir(), 'param.txt'), args.length > 0 ? args.join(' ') : 'empty')
  execSync('%SystemRoot%\\System32\\schtasks.exe /run /tn koala-clash-run')
}

export async function deleteElevateTask(): Promise<void> {
  try {
    execSync(`%SystemRoot%\\System32\\schtasks.exe /delete /tn "koala-clash-run" /f`)
  } catch {
    // ignore
  }
}

// The task starts the app it was created for. After the app moved to another folder it would
// start the old path, and the copy that hands over to it would quit with nothing left running.
export function elevateTaskRunsThisAppSync(): boolean {
  let xml: string
  try {
    // schtasks writes in the console's code page; in any other than UTF-8 a path outside ASCII
    // does not match, and the task is not used
    xml = execSync(
      'chcp 65001 >nul & %SystemRoot%\\System32\\schtasks.exe /query /tn "koala-clash-run" /xml',
      { stdio: 'pipe', windowsHide: true }
    ).toString('utf8')
  } catch {
    return false
  }
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
  const args = xml
    .match(/<Arguments>([^<]*)<\/Arguments>/)?.[1]
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => entities[name])
  const target = args?.match(/^"([^"]+)"/)?.[1]
  return !!target && path.resolve(target).toLowerCase() === path.resolve(exePath()).toLowerCase()
}

export async function checkElevateTask(): Promise<boolean> {
  return elevateTaskRunsThisAppSync()
}

export function resetAppConfig(): void {
  if (process.platform === 'win32') {
    spawn(
      'cmd',
      [
        '/C',
        `"timeout /t 2 /nobreak >nul && rmdir /s /q "${dataDir()}" && start "" "${exePath()}""`
      ],
      {
        shell: true,
        detached: true
      }
    ).unref()
  } else {
    const script = `while kill -0 ${process.pid} 2>/dev/null; do
  sleep 0.1
done
  rm -rf '${dataDir()}'
  ${process.argv.join(' ')} & disown
exit
`
    spawn('sh', ['-c', `"${script}"`], {
      shell: true,
      detached: true,
      stdio: 'ignore'
    })
  }
  app.quit()
}
