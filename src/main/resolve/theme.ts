import { readFile, writeFile } from 'fs/promises'
import { themesDir } from '../utils/dirs'
import path from 'path'
import axios from 'axios'
import https from 'https'
import { existsSync } from 'fs'
import { mainWindow } from '..'
import { floatingWindow } from './floatingWindow'
import { customTrayWindow } from './tray'

let insertedCSSKeyMain: string | undefined = undefined
let insertedCSSKeyFloating: string | undefined = undefined
let insertedCSSKeyTray: string | undefined = undefined

async function readTheme(theme: string): Promise<string> {
  if (!existsSync(path.join(themesDir(), theme))) return ''
  return await readFile(path.join(themesDir(), theme), 'utf-8')
}

export async function applyTheme(theme: string): Promise<void> {
  // `default.css` means no theme: only a subscription's `custom-css` styles the app. Older
  // versions let the user edit that file, and those edits no longer apply.
  const css = theme === 'default.css' ? '' : await readTheme(theme)
  await mainWindow?.webContents.removeInsertedCSS(insertedCSSKeyMain || '')
  insertedCSSKeyMain = await mainWindow?.webContents.insertCSS(css)
  try {
    await floatingWindow?.webContents.removeInsertedCSS(insertedCSSKeyFloating || '')
    insertedCSSKeyFloating = await floatingWindow?.webContents.insertCSS(css)
  } catch {
    // ignore
  }
  // The tray menu follows the same theme, including one a subscription sent via `custom-css`
  try {
    if (customTrayWindow && !customTrayWindow.isDestroyed()) {
      await customTrayWindow.webContents.removeInsertedCSS(insertedCSSKeyTray || '')
      insertedCSSKeyTray = await customTrayWindow.webContents.insertCSS(css)
    }
  } catch {
    // ignore
  }
}

export async function downloadCustomCss(
  url: string,
  proxy?: { protocol: string; host: string; port: number },
  existingFile?: string
): Promise<string> {
  const httpsAgent = new https.Agent()
  const res = await axios.get(url, {
    httpsAgent,
    ...(proxy && { proxy }),
    responseType: 'text',
    timeout: 15000
  })
  const css = String(res.data)
  const label = new URL(url).pathname.split('/').pop()?.replace(/\.css$/i, '') || 'Custom Theme'
  const content = `/* ${label} */\n${css}`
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
