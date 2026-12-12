import type { BrowserWindow, WebContents } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import { themesDir } from '../utils/dirs'
import path from 'path'
import axios from 'axios'
import https from 'https'
import { existsSync } from 'fs'
import { customTrayWindow, mainWindow } from '../windowState'

// Electron's CSS keys belong to a single WebContents. A newly created window has no old theme.
const insertedCSS = new WeakMap<WebContents, string>()

async function styleWindow(win: BrowserWindow | null, css: string): Promise<void> {
  if (!win || win.isDestroyed()) return
  const contents = win.webContents
  const previous = insertedCSS.get(contents)
  if (previous) {
    await contents.removeInsertedCSS(previous)
    insertedCSS.delete(contents)
  }
  if (css && !contents.isDestroyed()) {
    insertedCSS.set(contents, await contents.insertCSS(css))
  }
}

async function readTheme(theme: string): Promise<string> {
  if (!existsSync(path.join(themesDir(), theme))) return ''
  return await readFile(path.join(themesDir(), theme), 'utf-8')
}

export async function applyTheme(theme: string): Promise<void> {
  // `default.css` means no theme: only a subscription's `custom-css` styles the app. Older
  // versions let the user edit that file, and those edits no longer apply.
  const css = theme === 'default.css' ? '' : await readTheme(theme)
  await styleWindow(mainWindow, css)
  // The tray menu follows the same theme, including one a subscription sent via `custom-css`
  try {
    await styleWindow(customTrayWindow, css)
  } catch {
    // ignore
  }
}

export async function downloadCustomCss(
  url: string,
  proxy?: { protocol: string; host: string; port: number }
): Promise<string> {
  const httpsAgent = new https.Agent()
  const res = await axios.get(url, {
    httpsAgent,
    ...(proxy && { proxy }),
    responseType: 'text',
    timeout: 15000
  })
  const css = String(res.data)
  const label =
    new URL(url).pathname
      .split('/')
      .pop()
      ?.replace(/\.css$/i, '') || 'Custom Theme'
  return `/* ${label} */\n${css}`
}

export async function saveCustomCss(content: string, existingFile?: string): Promise<string> {
  if (existingFile) {
    const existingPath = path.join(themesDir(), existingFile)
    if (existsSync(existingPath)) {
      const existing = await readFile(existingPath, 'utf-8')
      if (existing === content) return existingFile
    }
    await writeFile(path.join(themesDir(), existingFile), content, 'utf-8')
    return existingFile
  }
  const filename = `custom-${Date.now().toString(16)}.css`
  await writeFile(path.join(themesDir(), filename), content, 'utf-8')
  return filename
}
