import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'

const sandbox = await mkdtemp(join(tmpdir(), 'life-line-browser-'))
const appPath = JSON.parse(await readFile('dist/manifest.webmanifest', 'utf8')).scope
const preview = resolve('tools/preview-pages.mjs')
let server
let browser
try {
  await cp('dist', join(sandbox, 'dist'), { recursive: true })
  server = spawn(process.execPath, [preview], {
    cwd: sandbox, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
  })
  const [output] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => { throw new Error('The Pages preview stopped before it was ready.') }),
  ])
  const url = output.toString().trim().split(' ').at(-1)
  assert.ok(new URL(url).pathname === appPath)
  browser = await chromium.launch({ executablePath: process.env.LIFE_LINE_CHROMIUM })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const editor = await context.newPage()
  const updater = await context.newPage()
  for (const page of [editor, updater]) {
    page.setDefaultTimeout(12_000)
    await page.goto(url)
    await page.getByText('Ready for offline use', { exact: true }).waitFor()
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  }

  const captureText = 'A disposable browser-smoke memory'
  await editor.getByRole('button', { name: 'Quick Capture', exact: true }).click()
  await editor.getByLabel('What came to mind?').fill(captureText)

  // Publish a distinct worker to the disposable server without modifying dist.
  const workerPath = join(sandbox, 'dist', 'sw.js')
  await writeFile(workerPath, (await readFile(workerPath, 'utf8')) + '\n/* Browser smoke second release */\n')
  await updater.evaluate(async () => (await navigator.serviceWorker.ready).update())
  const update = updater.getByRole('button', { name: 'Update when ready' })
  await update.waitFor()
  await update.click()
  await update.waitFor({ state: 'hidden' })
  assert.equal(await editor.getByLabel('What came to mind?').inputValue(), captureText)
  await editor.getByRole('button', { name: 'Close Quick Capture' }).click()

  await context.setOffline(true)
  await editor.close()
  const offline = await context.newPage()
  offline.setDefaultTimeout(12_000)
  await offline.goto(url)
  await offline.getByText('Offline · local archive available').waitFor()
  await offline.getByRole('button', { name: 'Resume draft' }).click()
  assert.equal(await offline.getByLabel('What came to mind?').inputValue(), captureText)
  await offline.getByRole('button', { name: 'Save capture' }).click()
  await offline.getByRole('button', { name: 'Done', exact: true }).click()
  await offline.getByRole('dialog', { name: 'Quick Capture' }).waitFor({ state: 'hidden' })
  await offline.getByLabel('Go to').selectOption('unsorted')
  await offline.getByText(captureText, { exact: false }).first().waitFor()
  assert.equal(await offline.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

  await offline.getByLabel('Go to').selectOption('data')
  const file = offline.waitForEvent('download')
  await offline.getByRole('button', { name: 'Back Up Life Line' }).click()
  const backup = await file
  assert.ok(backup.suggestedFilename().endsWith('.zip'))
  await offline.getByLabel('Choose archive').setInputFiles(await backup.path())
  await offline.getByRole('heading', { name: 'Ready to restore' }).waitFor()
  await offline.getByRole('button', { name: 'Merge archive' }).click()
  await offline.getByText('Restore complete.', { exact: false }).waitFor()
  const jsonDownload = offline.waitForEvent('download')
  await offline.getByRole('button', { name: 'Export JSON' }).click()
  const json = JSON.parse(await readFile(await (await jsonDownload).path(), 'utf8'))
  json.data.entries[0].id = 'must-not-import'
  await offline.getByLabel('Import JSON').setInputFiles({
    name: 'portable.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)),
  })
  await offline.getByRole('heading', { name: 'Review JSON import' }).waitFor()
  await offline.getByRole('button', { name: 'Cancel', exact: true }).click()
  await offline.getByRole('heading', { name: 'Review JSON import' }).waitFor({ state: 'hidden' })
  await offline.getByLabel('Go to').selectOption('unsorted')
  assert.equal(await offline.getByText(captureText, { exact: true }).count(), 1)
  await context.close()
  console.log('Browser smoke passed: cross-tab update, offline cold start, mobile capture, ZIP round trip and JSON cancellation.')
} finally {
  await browser?.close()
  if (server?.exitCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  await rm(sandbox, { recursive: true, force: true })
}
