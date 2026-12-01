import { http, HttpResponse } from 'msw'
import { adminOrigin } from '../src/api/admin'
import { publicFixture } from '../src/test/publicFixture'

export const authOrigin = 'https://storybook-auth.invalid'
const adminBase = adminOrigin()
const publicBase = import.meta.env.VITE_API_BASE_URL || '/backend'
const userId = '10000000-0000-4000-8000-000000000001'

export const apiUrls = {
  me: `${adminBase}/me`,
  dashboard: `${adminBase}/dashboard`,
  sources: `${adminBase}/sources`,
  candidates: `${adminBase}/candidates`,
  published: `${publicBase}/api/parking-spots`,
}

export const mswHandlers = [
  http.post(`${authOrigin}/auth/v1/token`, () =>
    HttpResponse.json({
      access_token: 'storybook-access-token',
      refresh_token: 'storybook-refresh-token',
      token_type: 'bearer',
      expires_in: 3600,
      user: {
        id: userId,
        aud: 'authenticated',
        role: 'authenticated',
        email: 'reviewer@storybook.invalid',
        app_metadata: {},
        user_metadata: {},
        created_at: '2026-01-01T00:00:00Z',
      },
    }),
  ),
  http.get(apiUrls.me, () =>
    HttpResponse.json({
      issuer: `${authOrigin}/auth/v1`,
      subject: userId,
      role: 'admin',
    }),
  ),
  http.get(apiUrls.dashboard, () =>
    HttpResponse.json({
      scope: 'backend_inventory',
      canonicalSpots: 5,
      publishedSpots: 2,
      pendingReviews: 3,
      reviewStates: { pending_review: 3 },
      capabilities: { behavioralAnalytics: false, communitySubmissions: false },
    }),
  ),
  http.get(apiUrls.sources, () =>
    HttpResponse.json({
      data: [
        {
          id: '20000000-0000-4000-8000-000000000001',
          name: 'OpenStreetMap',
          sourceType: 'osm',
          attribution: '© OpenStreetMap contributors',
          licenseName: 'ODbL',
          licenseUrl: 'https://www.openstreetmap.org/copyright',
          sourceUrl: null,
          sourceRecords: 123,
          osmFacilities: 10,
          osmRoadWays: 20,
          logicalSides: 30,
          classifiedFacilities: 8,
          cityParkingFeatures: 0,
          cityZoneFeatures: 0,
          geometryErrors: 2,
          lastSuccessfulImportAt: '2026-11-24T10:00:00Z',
          latestImport: null,
        },
      ],
      pagination: { offset: 0, limit: 25, total: 1 },
    }),
  ),
  http.get(apiUrls.candidates, () =>
    HttpResponse.json({
      data: [],
      pagination: { offset: 0, limit: 3, total: 0 },
    }),
  ),
  http.get(apiUrls.published, ({ request }) => {
    const params = new URL(request.url).searchParams
    return HttpResponse.json({
      scope: 'published',
      data: [publicFixture],
      pagination: {
        offset: Number(params.get('offset')),
        limit: Number(params.get('limit')),
        total: 1,
      },
    })
  }),
  // Keep the real map renderer offline without requesting tiles, fonts, or sprites.
  http.get(
    import.meta.env.VITE_MAP_STYLE_URL ||
      'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
    () =>
      HttpResponse.json({
        version: 8,
        sources: {},
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#f6f7f8' } },
        ],
      }),
  ),
]
