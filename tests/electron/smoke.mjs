import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

const userData = await mkdtemp(join(tmpdir(), 'koala-test-'))
const output = resolve('out/test-results')
await mkdir(output, { recursive: true })
const profile = process.argv.includes('--profile')
let app
let page
try {
  app = await electron.launch({
    args: ['tests/electron/main.cjs'],
    env: { ...process.env, KOALA_TEST_DIR: userData, KOALA_TRACE: profile ? '1' : '' }
  })
  page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text())
  })
  page.setDefaultTimeout(10000)
  await page.waitForURL(/index\.html/)
  await page.evaluate(() => {
    localStorage.setItem('language', 'en-US')
    localStorage.setItem('tourShown', 'true')
  })
  await page.reload()
  await page.locator('[data-guide="sidebar-home-button"]').waitFor()
  await page.getByRole('button', { name: 'Logs', exact: true }).click()
  await page.getByText('No logs yet').waitFor()
  const sendLogs = (batch) =>
    app.evaluate(({ BrowserWindow }, lines) => {
      BrowserWindow.getAllWindows()[0].webContents.send('mihomoLogs', lines)
    }, batch)
  await sendLogs(Array.from({ length: 500 }, (_, i) => ({ type: 'info', payload: 'Entry ' + i })))
  await page.getByText('Entry 499', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await sendLogs([{ type: 'info', payload: 'After pause' }])
  await page.getByText('1 new log').waitFor()
  assert.equal(await page.getByText('After pause').count(), 0)
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await page.getByText('After pause').waitFor()
  await page.screenshot({ path: join(output, 'logs.png') })
  await page.getByRole('button', { name: 'Clear logs' }).click()
  await page.getByText('No logs yet').waitFor()
  await page.getByRole('button', { name: 'Connections', exact: true }).click()
  await page.getByText('Reader', { exact: true }).waitFor()
  await page.getByText('Writer', { exact: true }).click()
  await page.getByText('Writer.example', { exact: true }).waitFor()
  await page.screenshot({ path: join(output, 'connections.png') })
  await page.getByText('Writer.example', { exact: true }).click()
  const details = page.getByRole('dialog')
  await details.getByText('Writer.example', { exact: false }).first().waitFor()
  await details.getByRole('button', { name: 'Close', exact: true }).click()
  await details.waitFor({ state: 'hidden' })
  await page.getByTitle('Close all connections').click()
  // Wait for the IPC handler, which can run later than the click on a slow runner.
  const closed = await app.evaluate(async () => {
    for (let i = 0; i < 100 && !globalThis.closedIds.length; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    return globalThis.closedIds
  })
  assert.deepEqual(closed, ['Writer'])
  const profiles = page.getByRole('button', { name: 'Profiles', exact: true })
  await profiles.dblclick()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Current runtime configuration').waitFor()
  await dialog
    .locator('.monaco-editor .view-lines')
    .getByText('rule', { exact: true })
    .first()
    .waitFor()
  await dialog.getByRole('switch').first().click()
  await dialog.locator('.monaco-diff-editor').waitFor()
  await dialog.getByText('direct', { exact: true }).first().waitFor()
  await page.screenshot({ path: join(output, 'editor.png') })
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
  if (profile) {
    const commits = await page.evaluate(() =>
      performance
        .getEntriesByType('measure')
        .filter((e) => e.name.startsWith('Koala React '))
        .map((e) => e.duration)
    )
    assert.ok(commits.length, 'React profiling build did not record commits')
    console.log(
      'React commits',
      commits.length,
      'longest render (ms)',
      Math.max(...commits).toFixed(2)
    )
    const trace = await app.evaluate(
      ({ contentTracing }, file) => contentTracing.stopRecording(file),
      join(output, 'renderer.pftrace')
    )
    console.log('Perfetto trace', trace)
  }
  console.log('Electron renderer, logs and scoped connection actions passed')
} catch (error) {
  if (page && !page.isClosed()) {
    console.error((await page.locator('body').innerText()).slice(0, 900))
    await page.screenshot({ path: join(output, 'failure.png') })
  }
  throw error
} finally {
  await app?.close()
  await rm(userData, { recursive: true, force: true, maxRetries: 3 })
}
