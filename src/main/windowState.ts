import { dialog, type BrowserWindow, type Tray } from 'electron'

// Modules that notify the UI must not load the entry point or register tray handlers.
// These live bindings follow the windows through lightweight mode and tray recreation.
export let mainWindow: BrowserWindow | null = null
export let customTrayWindow: BrowserWindow | null = null
export let tray: Tray | null = null

export function setMainWindow(win: BrowserWindow | null): void {
  mainWindow = win
}

export function setCustomTrayWindow(win: BrowserWindow | null): void {
  customTrayWindow = win
}

export function setTray(icon: Tray | null): void {
  tray = icon
}

export let needsFirstRunAdmin = false

export function setNeedsFirstRunAdmin(value: boolean): void {
  needsFirstRunAdmin = value
}

export let notQuitDialog = false

export function setNotQuitDialog(): void {
  notQuitDialog = true
}

export function showError(title: string, message: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('showError', title, message)
  } else {
    dialog.showErrorBox(title, message)
  }
}
