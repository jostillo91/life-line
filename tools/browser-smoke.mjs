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
  await editor.getByRole('button', { name: '+ Memory', exact: true }).click()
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
  await offline.getByRole('button', {name: 'More', exact: true}).click()
  await offline.getByRole('button', {name: 'Unsorted Memories', exact: true}).click()
  await offline.getByText(captureText, { exact: false }).first().waitFor()
  assert.equal(await offline.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)

  await offline.getByRole('button', {name: 'More', exact: true}).click()
  await offline.getByRole('button', {name: 'Backup & Restore', exact: true}).click()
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
  await offline.getByRole('button', {name: 'More', exact: true}).click()
  await offline.getByRole('button', {name: 'Unsorted Memories', exact: true}).click()
  assert.equal(await offline.getByText(captureText, { exact: true }).count(), 1)
  await offline.getByRole('button', {name: '+ Memory', exact: true}).click()
  const capture = offline.getByRole('dialog', {name: 'Quick Capture'})
  await capture.getByLabel('What came to mind?').fill('Photo timestamp smoke memory')
  await capture.getByText('Title, date or attachments (optional)', {exact: true}).click()
  // Synthetic 16px JPEG with EXIF DateTimeOriginal set to July 14, 2019.
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/4QBIRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAAZADAAIAAAAUAAAALAAAAAAyMDE5OjA3OjE0IDE1OjIzOjQ1AP/bAEMACAYGBwYFCAcHBwkJCAoMFA0MCwsMGRITDxQdGh8eHRocHCAkLicgIiwjHBwoNyksMDE0NDQfJzk9ODI8LjM0Mv/bAEMBCQkJDAsMGA0NGDIhHCEyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMv/AABEIABAAEAMBIgACEQEDEQH/xAAfAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgv/xAC1EAACAQMDAgQDBQUEBAAAAX0BAgMABBEFEiExQQYTUWEHInEUMoGRoQgjQrHBFVLR8CQzYnKCCQoWFxgZGiUmJygpKjQ1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4eLj5OXm5+jp6vHy8/T19vf4+fr/xAAfAQADAQEBAQEBAQEBAAAAAAAAAQIDBAUGBwgJCgv/xAC1EQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2gAMAwEAAhEDEQA/AONooopnln//2Q==', 'base64')
  await capture.locator('input[type="file"][accept="image/*"]').setInputFiles({
    name: 'photo.jpg', mimeType: 'image/jpeg', buffer: jpeg,
  })
  await capture.getByRole('button', {name: 'Find photo date'}).click()
  await capture.getByRole('button', {name: 'Use photo date · Jul 14, 2019'}).click()
  await capture.getByRole('button', {name: 'Save capture'}).click()
  await capture.getByText('Available on Timeline.', {exact: false}).waitFor()
  await capture.getByRole('button', {name: 'Done', exact: true}).click()
  await offline.getByRole('button', {name: 'Journal', exact: true}).click()
  await offline.getByRole('button', {name: /Jul 14, 2019.*Photo timestamp smoke memory/}).waitFor()
  await context.close()
  console.log('Browser smoke passed: cross-tab update, offline cold start, mobile capture, ZIP round trip, JSON cancellation and EXIF placement.')
} finally {
  await browser?.close()
  if (server?.exitCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  await rm(sandbox, { recursive: true, force: true })
}
