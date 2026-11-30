import { test, expect } from '@playwright/test'
import type { Review, ReviewDetail } from '../src/api/admin'
const userId = '10000000-0000-4000-8000-000000000001'
const sourceId = '20000000-0000-4000-8000-000000000001'
const member = { issuer: 'http://127.0.0.1:54321/auth/v1', subject: userId, role: 'admin' }
const paged = (data: unknown[]) => ({
  data,
  pagination: { limit: 25, offset: 0, total: data.length },
})
const source = {
  id: sourceId,
  name: 'OpenStreetMap',
  sourceType: 'osm',
  attribution: 'OpenStreetMap contributors',
  licenseName: 'ODbL',
  licenseUrl: 'https://www.openstreetmap.org/copyright',
  sourceUrl: 'https://www.openstreetmap.org',
  sourceRecords: 123,
  osmFacilities: 10,
  osmRoadWays: 20,
  logicalSides: 30,
  classifiedFacilities: 8,
  cityParkingFeatures: 0,
  cityZoneFeatures: 0,
  geometryErrors: 2,
  lastSuccessfulImportAt: '2026-01-01T00:00:00Z',
  latestImport: null,
}
const candidates = Array.from({ length: 18 }, (_, index) => {
  const lon = 24.55 + index * 0.06,
    lat = 60.08 + (index % 4) * 0.05
  const record = `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
  const roadside = index % 3 === 1
  return {
    kind: roadside ? 'osm_roadside' : 'osm_dedicated',
    id: roadside ? `50000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}` : record,
    source_record_id: record,
    observation_id: roadside
      ? `50000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
      : null,
    source_id: sourceId,
    source_type: 'osm',
    eligibility: 'free_candidate',
    publication_status: null,
    evidence: {
      fee: 'free',
      access: 'public',
      side: roadside ? 'left' : null,
      restrictions: {
        maxStayMinutes: index % 4 === 0 ? null : index % 2 ? 120 : 30,
        parkingDiscRequired: index % 2 === 1,
      },
    },
    geometry:
      index % 3 === 0
        ? { type: 'Point', coordinates: [lon, lat] }
        : roadside
          ? {
              type: 'LineString',
              coordinates: [
                [lon, lat],
                [lon + 0.001, lat + 0.001],
              ],
            }
          : {
              type: 'Polygon',
              coordinates: [
                [
                  [lon, lat],
                  [lon + 0.001, lat],
                  [lon + 0.001, lat + 0.001],
                  [lon, lat],
                ],
              ],
            },
  }
})
function evidenceFor(row: (typeof candidates)[number]) {
  const index = candidates.indexOf(row)
  const classification = { ...row.evidence, eligibility: row.eligibility, qualityFlags: [] }
  return {
    id: row.source_record_id,
    external_id: String(12345 + index),
    external_element_type: row.kind === 'osm_roadside' ? 'way' : 'node',
    raw_data: {
      tags: {
        amenity: 'parking',
        'addr:street': `Testikatu ${index + 1}`,
        'addr:city': 'Helsinki',
        ...(row.kind === 'osm_roadside' ? { 'parking:left': 'lane' } : {}),
      },
    },
    geometry_error: null,
    geometry: row.geometry,
    dedicated_classification: row.kind === 'osm_roadside' ? null : classification,
    roadside_classification: row.kind === 'osm_roadside' ? classification : null,
    side: row.kind === 'osm_roadside' ? 'left' : null,
    active: row.kind === 'osm_roadside' ? true : null,
    evidence_version: 'browser-test',
    name: 'OpenStreetMap',
    attribution: 'OpenStreetMap contributors',
    license_name: 'ODbL',
    license_url: null,
    source_url: null,
  }
}
const session = {
  access_token: 'opaque-browser-test-token',
  refresh_token: 'opaque-browser-test-refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: {
    id: userId,
    email: 'reviewer@example.invalid',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  },
}
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization,content-type,apikey,x-client-info,x-supabase-api-version',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
}
test.beforeEach(async ({ page }) => {
  await page.route('**/test-map-style.json', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#edf1f4' } },
        ],
      },
    }),
  )
  await page.route('http://127.0.0.1:54321/**', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers })
      : route.fulfill({ headers, json: route.request().url().includes('/token') ? session : {} }),
  )
  await page.route('http://127.0.0.1:3009/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (route.request().method() !== 'GET')
      return route.fulfill({
        status: 422,
        headers,
        json: {
          status: 'error',
          code: 'INVALID_REVIEW',
          message: 'Browser tests never create live parking.',
        },
      })
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/admin/v1', '')
    let data: unknown = paged([])
    if (path === '/me') data = member
    else if (path === '/dashboard')
      data = {
        scope: 'backend_inventory',
        canonicalSpots: 5,
        publishedSpots: 2,
        pendingReviews: 3,
        reviewStates: { pending_review: 3 },
        capabilities: { behavioralAnalytics: false, communitySubmissions: false },
      }
    else if (path === '/sources') data = paged([source])
    else if (path === '/candidates') {
      let rows = candidates.filter(
        (row) =>
          (!url.searchParams.get('kind') || row.kind === url.searchParams.get('kind')) &&
          (!url.searchParams.get('eligibility') ||
            row.eligibility === url.searchParams.get('eligibility')),
      )
      if (url.searchParams.has('bbox')) {
        const [w, so, e, n] = url.searchParams.get('bbox')!.split(',').map(Number)
        rows = rows.filter((row) => {
          const index = candidates.indexOf(row)
          const lon = 24.55 + index * 0.06,
            lat = 60.08 + (index % 4) * 0.05
          return lon >= w && lon <= e && lat >= so && lat <= n
        })
      }
      rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id))
      const offset = Number(url.searchParams.get('offset') || 0),
        limit = Number(url.searchParams.get('limit') || 25)
      data = {
        data: rows.slice(offset, offset + limit),
        pagination: { limit, offset, total: rows.length },
      }
    } else if (path.startsWith('/candidates/')) {
      const row = candidates.find((row) => path.endsWith(row.id))!
      data = { kind: row.kind, id: row.id, evidence: evidenceFor(row), observations: [] }
    } else if (path.endsWith('/evidence')) {
      const row = candidates.find((row) => path.includes(row.source_record_id))!
      data = { data: evidenceFor(row) }
    } else if (path.endsWith('/matches'))
      data = {
        identityConfirmed: false,
        warning: 'Proximity is supporting context only.',
        ...paged([]),
      }
    else if (path === '/comparisons')
      data = {
        distanceMeters: 15,
        limit: 25,
        offset: 0,
        coverage: { validCityParkingFeatures: 0, scope: 'Imported coverage' },
        hasMore: false,
        nextOffset: null,
        countsInPage: {},
        unmatchedWithinRadius: [],
        pairs: [],
        limitations: ['Identity unconfirmed.'],
      }
    return route.fulfill({ headers, json: data })
  })
  await page.route('**/backend/**', (route) =>
    route.fulfill({
      json: route.request().url().endsWith('/health')
        ? { status: 'ok' }
        : { scope: 'published', ...paged([]) },
    }),
  )
  await page.goto('/parking-spots')
  await expect(page.getByRole('heading', { name: 'Sign in to FreePark Admin' })).toBeVisible()
  await page.getByLabel('Email').fill('reviewer@example.invalid')
  await page.getByLabel('Password').fill('browser-test-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Parking spots', exact: true })).toBeVisible()
})
async function navigate(page: import('@playwright/test').Page, name: string, mobile: boolean) {
  if (mobile) await page.getByRole('button', { name: 'Open navigation' }).click()
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('link', { name, exact: true })
    .click()
}

test('authenticated overview proportions, MapLibre worker and responsive navigation', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && /Worker failed|layers\./.test(message.text()))
      errors.push(message.text())
  })
  const mobile = info.project.name === 'mobile'
  await navigate(page, 'Overview', mobile)
  await expect(page.locator('.metric-value').first()).toHaveText('2')
  await expect(page.getByRole('region', { name: 'Interactive Helsinki parking map' })).toBeVisible()
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()
  await expect(page.locator('.map-frame')).toHaveAttribute('data-map-ready', 'true', {
    timeout: 20000,
  })
  await page.screenshot({ path: info.outputPath('overview.png'), fullPage: true })
  await navigate(page, 'Parking spots', mobile)
  await page.getByRole('button', { name: 'Map and list view' }).click()
  await expect(page.locator('.map-frame')).toHaveAttribute('data-map-ready', 'true', {
    timeout: 20000,
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  expect(errors).toEqual([])
})

test('live candidate inspection, explicit creation guard and keyboard focus restoration', async ({
  page,
}) => {
  const posts: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes(':3009')) posts.push(request.url())
  })
  await page.getByText('Advanced filters', { exact: true }).click()
  await page.getByRole('combobox', { name: 'Browse candidates' }).selectOption('free_candidate')
  await page.getByRole('combobox', { name: 'Candidate kind' }).selectOption('osm_roadside')
  const row = page.getByRole('button', { name: 'Testikatu 2, Helsinki', exact: true })
  await row.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Technical details', { exact: true }).click()
  await expect(dialog.getByText('Original parking tags and source payload')).toBeVisible()
  await expect(
    dialog.getByText('Original road centerline · not exact parking geometry'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Start review', exact: true }).click()
  await dialog
    .getByLabel('Review reason')
    .fill('Inspect real roadside signage before any verification decision.')
  await dialog.getByRole('button', { name: 'Review creation' }).click()
  await expect(dialog.getByRole('button', { name: 'Confirm create review' })).toBeVisible()
  expect(posts).toEqual([])
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await expect(row).toBeFocused()
})

test('demo filtering and publication isolation', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile'
  await navigate(page, 'Settings', mobile)
  await page.getByRole('radio', { name: /Demo data/ }).check()
  await navigate(page, 'Parking spots', mobile)
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes(':3009')) requests.push(request.url())
  })
  const row = page.getByRole('button', { name: 'Synthetic dedicated area 07', exact: true })
  await row.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(row).toBeFocused()
  await page.getByRole('textbox', { name: 'Search candidates' }).fill('no such location')
  await expect(page.getByText('No candidates match these filters')).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  expect(requests).toEqual([])
  await page.screenshot({ path: info.outputPath('parking-demo.png'), fullPage: true })
})

test('route restoration, source import drawer and real logout', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile'
  for (const [path, title] of [
    ['/moderation', 'Moderation'],
    ['/analytics', 'Analytics'],
    ['/settings', 'Settings'],
    ['/data-sources', 'Data sources'],
  ]) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
  }
  await page.getByRole('button', { name: 'Inspect source' }).click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Historical import runs' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  if (mobile) await page.getByRole('button', { name: 'Open navigation' }).click()
  const logout = page.waitForRequest(
    (request) => request.url().includes(':54321/auth/v1/logout') && request.method() === 'POST',
  )
  await page.getByRole('button', { name: 'Log out', exact: true }).click()
  await logout
  await expect(page.getByRole('heading', { name: 'Sign in to FreePark Admin' })).toBeVisible()
  await page.goto('/overview')
  await expect(page.getByRole('heading', { name: 'Sign in to FreePark Admin' })).toBeVisible()
})

test('desktop layout keeps overview proportions and every candidate reachable', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop proportions check.')
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    await navigate(page, 'Overview', false)
    await expect(page.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true)
    await expect(page.locator('main')).toHaveCSS('overflow-y', 'auto')
    await navigate(page, 'Parking spots', false)
    await expect(page.locator('.row-link').first()).toBeVisible()
  }
})

test('ten source geometries persist, map clicks inspect them, and shortlist removal is local', async ({
  page,
}, info) => {
  const posts: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes(':3009')) posts.push(request.url())
  })
  await page.getByText('Advanced filters', { exact: true }).click()
  await page.getByRole('combobox', { name: 'Browse candidates' }).selectOption('shortlist')
  const rows = page.locator('tr[data-candidate-key]')
  await expect(rows).toHaveCount(10)
  await expect(page.locator('.map-frame')).toHaveAttribute('data-feature-count', '10')
  await expect(page.locator('.map-frame')).toHaveAttribute('data-map-ready', 'true')
  const keys = await rows.evaluateAll((elements) =>
    elements.map((el) => el.getAttribute('data-candidate-key')),
  )
  const first = page.getByRole('button', { name: 'Testikatu 1, Helsinki', exact: true })
  await first.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('complementary', { name: 'Selected parking location' }),
  ).toContainText('Testikatu 1, Helsinki')
  await page.getByRole('button', { name: 'Close map preview' }).click()
  const canvas = page.locator('.maplibregl-canvas')
  await expect(canvas).toBeVisible()
  await expect(page.locator('.map-frame')).toHaveAttribute('data-map-ready', 'true')
  const box = await canvas.boundingBox()
  await canvas.click({ position: { x: box!.width / 2, y: box!.height / 2 } })
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await rows
    .first()
    .getByRole('button', { name: /Remove .* from shortlist/ })
    .click()
  await expect(rows).toHaveCount(9)
  await page.reload()
  await page.getByText('Advanced filters', { exact: true }).click()
  await page.getByRole('combobox', { name: 'Browse candidates' }).selectOption('shortlist')
  await expect(rows).toHaveCount(9)
  const after = await rows.evaluateAll((elements) =>
    elements.map((el) => el.getAttribute('data-candidate-key')),
  )
  expect(after).toEqual(keys.slice(1))
  await page.getByRole('button', { name: 'Replenish shortlist' }).click()
  await expect(rows).toHaveCount(10)
  expect(
    await rows.evaluateAll((elements) =>
      elements.map((el) => el.getAttribute('data-candidate-key')),
    ),
  ).not.toContain(keys[0])
  await page
    .getByRole('combobox', { name: 'Free parking duration (loaded results only)' })
    .selectOption('120')
  await expect(page.locator('.map-frame')).toHaveAttribute(
    'data-feature-count',
    String(await rows.count()),
  )
  for (const row of await rows.all())
    await expect(row.locator('td').nth(1)).not.toContainText('Unknown')
  await page.locator('.map-frame').scrollIntoViewIfNeeded()
  await expect(page.locator('.map-frame')).toHaveAttribute('data-map-ready', 'true')
  expect(posts).toEqual([])
  await page.locator('.map-frame').screenshot({ path: info.outputPath('candidate-geometries.png') })
  await page.locator('.candidate-table').scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('free-candidates.png') })
})
test('analytics explains units and human progress without sampled completeness', async ({
  page,
}, info) => {
  await navigate(page, 'Analytics', info.project.name === 'mobile')
  await expect(page.getByRole('heading', { name: 'Parking data overview' })).toBeVisible()
  await expect(
    page.getByRole('table', { name: 'Imported classifications by measurement unit' }),
  ).toBeVisible()
  await expect(
    page.getByRole('table', { name: 'Source information available in bounded samples' }),
  ).toHaveCount(0)
  await expect(page.getByText('Bounded sample · not a citywide percentage')).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'What information still needs checking?' }),
  ).toHaveCount(0)
  await page.getByRole('heading', { name: 'Human verification progress' }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('analytics.png') })
})

test('one compact inspection publishes through the protected sequence with no repeated forms', async ({
  page,
}, info) => {
  const reviewId = '40000000-0000-4000-8000-000000000001'
  const row = candidates[0]
  let published = false
  let current: Review = {
    id: reviewId,
    state: 'pending_review',
    version: 3,
    spotId: null,
    primarySourceRecordId: row.source_record_id,
    geometry: null,
    geometryOrigin: 'source',
    geometryJustification: null,
    evidence: null,
    lastVerifiedAt: null,
    validUntil: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  const history: ReviewDetail['history'] = []
  const calls: { action: string; body: Record<string, unknown> }[] = []
  await page.route(/:3009\/api\/admin\/v1\/reviews(?:\/.*)?$/, (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (request.method() === 'POST') {
      const action = path.split('/').at(-1)!,
        body = request.postDataJSON()
      calls.push({ action, body })
      if (action !== 'reviews') {
        expect(body.expectedVersion).toBe(current.version)
        current = {
          ...current,
          version: current.version + 2,
          ...(action === 'evidence' ? { evidence: body.evidence } : {}),
          ...(action === 'decision' ? { state: body.state } : {}),
          ...(action === 'decision'
            ? {
                lastVerifiedAt: new Date().toISOString(),
                validUntil: new Date(Date.now() + 90 * 86400000).toISOString(),
              }
            : {}),
          ...(action === 'approve' ? { spotId: sourceId } : {}),
        }
        if (action === 'publish') published = true
      }
      history.unshift({
        id: `60000000-0000-4000-8000-${String(calls.length).padStart(12, '0')}`,
        reviewId,
        actorId: userId,
        actorOrigin: 'authenticated_admin',
        action:
          action === 'decision' ? 'verify' : action === 'evidence' ? 'attach_evidence' : action,
        previousState: null,
        newState: {
          version: current.version,
          spot: { publicationStatus: published ? 'published' : 'draft' },
        },
        reason: body.reason,
        evidence: {},
        createdAt: new Date().toISOString(),
      })
      return route.fulfill({ headers, json: { data: current } })
    }
    if (path.endsWith('/audit')) return route.fulfill({ headers, json: paged(history) })
    return route.fulfill({
      headers,
      json: {
        review: current,
        effectiveState: current.state,
        currentSources: [
          {
            sourceRecordId: row.source_record_id,
            evidenceVersion: 'browser-test',
            snapshot: { geometry: row.geometry },
            geometry: null,
            geometryValid: true,
            geometryType: 'POINT',
          },
        ],
        inspectedSources: [
          {
            reviewId,
            sourceRecordId: row.source_record_id,
            observationId: null,
            evidenceVersion: 'browser-test',
            inspectedSnapshot: { geometry: row.geometry },
          },
        ],
        conflicts: [],
        history,
        historyLimit: 100,
      },
    })
  })
  await page
    .locator('tr[data-candidate-key]')
    .filter({ has: page.getByRole('button', { name: 'Testikatu 1, Helsinki', exact: true }) })
    .getByRole('button', { name: 'Review & publish', exact: true })
    .click()
  const quick = page.getByRole('region', { name: 'Quick parking publication' })
  const submit = quick.getByRole('button', { name: 'Verify, approve & publish' })
  await expect(submit).toBeDisabled()
  await quick
    .getByLabel('Photo URL or stable reference')
    .fill('https://example.invalid/browser-test-sign.jpg')
  const notes =
    'Mocked browser inspection documenting fee, access, unrestricted availability and exact parking geometry.'
  await quick.getByLabel('Inspection notes').fill(notes)
  await expect(submit).toBeDisabled()
  expect(calls).toHaveLength(0)
  await quick.getByLabel(/^I checked the cited evidence and exact geometry/).check()
  await submit.click()
  await expect(quick).toContainText(
    'Published. This parking location is now available through public search.',
  )
  expect(calls.map((call) => call.action)).toEqual([
    'reviews',
    'evidence',
    'decision',
    'approve',
    'publish',
  ])
  expect(calls.every((call) => call.body.reason === notes)).toBe(true)
  await quick.getByRole('button', { name: 'Open saved review' }).click()
  await expect(page.getByRole('region', { name: 'Quick parking publication' })).toContainText(
    'Published.',
  )
  await expect(page.getByText('Individual review actions')).toBeVisible()
  await page.screenshot({ path: info.outputPath('compact-publication.png') })
})
