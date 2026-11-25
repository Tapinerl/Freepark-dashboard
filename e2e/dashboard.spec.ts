import { test, expect } from '@playwright/test'
test.beforeEach(async ({ page }) => {
  await page.route('**/backend/**', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('/health')
        ? { status: 'ok' }
        : { scope: 'published', data: [], pagination: { limit: 10, offset: 0, total: 0 } },
    }),
  )
})
test('overview proportions, map initialization and responsive navigation', async ({
  page,
}, testInfo) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('Worker failed'))
      pageErrors.push(message.text())
  })
  await page.goto('/overview')
  await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
  await expect(page.locator('.metric-value').first()).toHaveText('0')
  await expect(page.getByRole('region', { name: 'Interactive Helsinki parking map' })).toBeVisible()
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()
  await expect(page.locator('.map-frame')).toHaveAttribute('data-map-ready', 'true', {
    timeout: 20000,
  })
  await page.screenshot({ path: testInfo.outputPath('overview.png'), fullPage: true })
  const mobile = testInfo.project.name === 'mobile'
  if (mobile) await page.getByRole('button', { name: 'Open navigation' }).click()
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name: 'Parking spots' })
    .click()
  await expect(page.getByRole('heading', { name: 'Parking spots', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  expect(pageErrors).toEqual([])
})
test('fixture review, keyboard drawer behavior and no mutations', async ({ page }, testInfo) => {
  const invalid: string[] = []
  page.on('request', (request) => {
    if (
      request.url().includes('/backend/') &&
      (request.method() !== 'GET' || request.url().includes('/admin'))
    )
      invalid.push(request.url())
  })
  await page.goto('/parking-spots')
  await page.getByRole('button', { name: 'Explore with demo data' }).click()
  const row = page.getByRole('button', { name: 'Synthetic dedicated area 01', exact: true })
  await row.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(row).toBeFocused()
  await page.getByRole('textbox', { name: 'Search candidates' }).fill('no such location')
  await expect(page.getByText('No candidates match these filters')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await page.screenshot({ path: testInfo.outputPath('parking-spots.png'), fullPage: true })
  expect(invalid).toEqual([])
})
test('direct routes, unavailable authentication and source details', async ({ page }) => {
  for (const [route, title] of [
    ['/moderation', 'Moderation'],
    ['/analytics', 'Analytics'],
    ['/settings', 'Settings'],
    ['/data-sources', 'Data sources'],
  ]) {
    await page.goto(route)
    await expect(page.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    if (route === '/settings') {
      const trigger = page.getByRole('button', { name: 'Reset interface preferences' })
      await trigger.click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).not.toBeVisible()
      await expect(trigger).toBeFocused()
    }
  }
  await page.getByRole('button', { name: 'Inspect source' }).first().click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'OpenStreetMap', exact: true }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
})

test('current desktop pages fit the viewport and future content can scroll', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Small screens retain the scrolling layout.')
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto('/settings')
    for (const mode of ['live', 'demo']) {
      if (mode === 'demo') {
        await page.getByRole('link', { name: 'Settings', exact: true }).click()
        await page.getByRole('radio', { name: /Demo data/ }).check()
      }
      for (const name of ['Overview', 'Moderation', 'Parking spots', 'Analytics', 'Data sources']) {
        await page
          .getByRole('navigation', { name: 'Main navigation' })
          .getByRole('link', { name, exact: true })
          .click()
        await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible()
        const main = page.locator('main')
        await expect
          .poll(() => main.evaluate((el) => el.scrollHeight - el.clientHeight), {
            message: `${name}, ${mode}, ${width}×${height}`,
          })
          .toBeLessThanOrEqual(1)
        if (name === 'Overview') {
          const panel = page.locator('.area-panel')
          expect(
            await panel.evaluate((el) => el.scrollHeight - el.clientHeight),
          ).toBeLessThanOrEqual(1)
        }
        if (name === 'Parking spots' && mode === 'demo') {
          await page.getByRole('checkbox', { name: 'Select all visible rows' }).check()
          await expect
            .poll(() => main.evaluate((el) => el.scrollHeight - el.clientHeight))
            .toBeLessThanOrEqual(1)
          await page.getByRole('button', { name: 'Map and list view' }).click()
          await expect
            .poll(() => main.evaluate((el) => el.scrollHeight - el.clientHeight))
            .toBeLessThanOrEqual(1)
          await page.getByRole('checkbox', { name: 'Select all visible rows' }).uncheck()
          const visibleNames: string[] = []
          while (true) {
            visibleNames.push(...(await page.locator('.row-link').allTextContents()))
            const next = page.getByRole('button', { name: 'Next page' })
            if (await next.isDisabled()) break
            await next.click()
          }
          expect(visibleNames).toHaveLength(11)
          expect(new Set(visibleNames).size).toBe(11)
        }
      }
    }
  }
  await page.locator('main').evaluate((main) => {
    const extra = document.createElement('section')
    extra.style.minHeight = '200vh'
    extra.textContent = 'Additional future content'
    main.append(extra)
  })
  expect(await page.locator('main').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
  await expect(page.locator('main')).toHaveCSS('overflow-y', 'auto')
})
