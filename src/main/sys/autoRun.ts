import { exePath, homeDir, taskDir } from '../utils/dirs'
import { execWithElevation, isRunningAsAdmin } from '../utils/elevation'
import { getAppConfig } from '../config/app'
import { app } from 'electron'
import { mkdir, readFile, rm, writeFile } from 'fs/promises'
import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { promisify } from 'util'
import path from 'path'

const appName = 'koala-clash'

const taskXml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <LogonTrigger>
      <Enabled>true</Enabled>
      <Delay>PT3S</Delay>
    </LogonTrigger>
  </Triggers>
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

async function taskExists(): Promise<boolean> {
  const execFilePromise = promisify(execFile)
  try {
    const { stdout } = await execFilePromise('schtasks.exe', ['/query', '/tn', `${appName}`])
    return stdout.includes(appName)
  } catch (e) {
    return false
  }
}

// On Windows the task starts the app with admin rights. With the service the app needs none and
// starts from the Run key instead, which also keeps it out of Task Scheduler's job.
async function autoRunUnelevated(): Promise<boolean> {
  const { corePermissionMode = 'elevated' } = await getAppConfig()
  return corePermissionMode === 'service'
}

export async function checkAutoRun(): Promise<boolean> {
  if (process.platform === 'win32') {
    // Not when it was turned off in Task Manager
    return app.getLoginItemSettings().executableWillLaunchAtLogin || (await taskExists())
  }

  if (process.platform === 'darwin') {
    const execFilePromise = promisify(execFile)
    const { stdout } = await execFilePromise('osascript', [
      '-e',
      `tell application "System Events" to get the name of every login item`
    ])
    return stdout.includes(exePath().split('.app')[0].replace('/Applications/', ''))
  }

  if (process.platform === 'linux') {
    return existsSync(path.join(homeDir, '.config', 'autostart', `${appName}.desktop`))
  }
  return false
}

export async function enableAutoRun(): Promise<void> {
  if (process.platform === 'win32' && (await autoRunUnelevated())) {
    // A task left from before would start a second, elevated instance
    if (await taskExists()) {
      await execWithElevation('schtasks.exe', ['/delete', '/tn', `${appName}`, '/f'])
    }
    app.setLoginItemSettings({ openAtLogin: true })
  } else if (process.platform === 'win32') {
    const taskFilePath = path.join(taskDir(), `${appName}.xml`)
    await writeFile(taskFilePath, Buffer.from(`\ufeff${taskXml}`, 'utf-16le'))
    await execWithElevation('schtasks.exe', [
      '/create',
      '/tn',
      `${appName}`,
      '/xml',
      `${taskFilePath}`,
      '/f'
    ])
    app.setLoginItemSettings({ openAtLogin: false })
  }
  if (process.platform === 'darwin') {
    const execFilePromise = promisify(execFile)
    await execFilePromise('osascript', [
      '-e',
      `tell application "System Events" to make login item at end with properties {path:"${exePath().split('.app')[0]}.app", hidden:false}`
    ])
  }
  if (process.platform === 'linux') {
    let desktop = `
[Desktop Entry]
Name=koala-clash
Exec=${exePath()} %U
Terminal=false
Type=Application
Icon=koala-clash
StartupWMClass=koala-clash
Comment=Koala Clash
Categories=Utility;
`

    if (existsSync(`/usr/share/applications/${appName}.desktop`)) {
      desktop = await readFile(`/usr/share/applications/${appName}.desktop`, 'utf8')
    }
    const autostartDir = path.join(homeDir, '.config', 'autostart')
    if (!existsSync(autostartDir)) {
      await mkdir(autostartDir, { recursive: true })
    }
    const desktopFilePath = path.join(autostartDir, `${appName}.desktop`)
    await writeFile(desktopFilePath, desktop)
  }
}

export async function disableAutoRun(): Promise<void> {
  if (process.platform === 'win32') {
    app.setLoginItemSettings({ openAtLogin: false })
    if (await taskExists()) {
      await execWithElevation('schtasks.exe', ['/delete', '/tn', `${appName}`, '/f'])
    }
  }
  if (process.platform === 'darwin') {
    const execFilePromise = promisify(execFile)
    await execFilePromise('osascript', [
      '-e',
      `tell application "System Events" to delete login item "${exePath().split('.app')[0].replace('/Applications/', '')}"`
    ])
  }
  if (process.platform === 'linux') {
    const desktopFilePath = path.join(homeDir, '.config', 'autostart', `${appName}.desktop`)
    await rm(desktopFilePath)
  }
}

// Moves an autorun set up for the other permission mode: with the service the elevated task would
// start the app elevated, without it the Run key would start it without the rights its core
// needs. Changing the task takes admin rights, so this waits for an elevated start rather than
// prompting.
export async function syncAutoRun(): Promise<void> {
  if (process.platform !== 'win32' || !(await isRunningAsAdmin())) return
  const misplaced = (await autoRunUnelevated())
    ? await taskExists()
    : app.getLoginItemSettings().openAtLogin
  if (misplaced) await enableAutoRun()
}
