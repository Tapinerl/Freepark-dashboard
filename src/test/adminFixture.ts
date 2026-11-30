import type { AuthChangeEvent, Session, SupabaseClient } from '@supabase/supabase-js'
import type { Candidate, Member, Review, ReviewDetail, Source } from '../api/admin'
import type { Evidence } from '../api/reviewValidation'
import { vi } from 'vitest'
import { discoveryItem, discoverySummary } from './discoveryFixture'
export const ids = {
  user: '10000000-0000-4000-8000-000000000001',
  source: '20000000-0000-4000-8000-000000000001',
  record: '30000000-0000-4000-8000-000000000001',
  review: '40000000-0000-4000-8000-000000000001',
  observation: '50000000-0000-4000-8000-000000000001',
  audit: '60000000-0000-4000-8000-000000000001',
}
export const member: Member = {
  issuer: 'https://test.invalid/auth/v1',
  subject: ids.user,
  role: 'admin',
}
export const fakeSession = (user = ids.user): Session => ({
  access_token: `opaque-test-token-${user}`,
  refresh_token: 'opaque-test-refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: {
    id: user,
    email: 'reviewer@example.invalid',
    aud: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-01-01T00:00:00Z',
  },
})
export function fakeAuth(initial: Session | null = fakeSession()) {
  let session = initial
  let listener: ((event: AuthChangeEvent, session: Session | null) => void) | undefined
  const auth = {
    getSession: vi.fn(async () => ({ data: { session }, error: null })),
    refreshSession: vi.fn(async () => {
      session = fakeSession(session?.user.id)
      listener?.('TOKEN_REFRESHED', session)
      return { data: { session }, error: null }
    }),
    signInWithPassword: vi.fn(async () => {
      session = fakeSession()
      listener?.('SIGNED_IN', session)
      return { data: { session }, error: null }
    }),
    signOut: vi.fn(async () => {
      session = null
      listener?.('SIGNED_OUT', null)
      return { error: null }
    }),
    onAuthStateChange: vi.fn((callback: typeof listener) => {
      listener = callback
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              listener = undefined
            },
          },
        },
      }
    }),
  }
  return {
    client: { auth } as unknown as SupabaseClient,
    auth,
    emit: (event: AuthChangeEvent, next: Session | null) => {
      session = next
      listener?.(event, next)
    },
  }
}
export const candidate: Candidate = {
  kind: 'osm_dedicated',
  id: ids.record,
  source_record_id: ids.record,
  observation_id: null,
  source_id: ids.source,
  source_type: 'osm',
  eligibility: 'free_candidate',
  publication_status: null,
  evidence: { fee: 'free', access: 'public' },
  geometry: { type: 'Point', coordinates: [24.94, 60.17] },
}
export const review: Review = {
  id: ids.review,
  state: 'pending_review',
  version: 7,
  spotId: null,
  primarySourceRecordId: ids.record,
  geometry: null,
  geometryOrigin: 'source',
  geometryJustification: null,
  evidence: null,
  lastVerifiedAt: null,
  validUntil: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}
export const inspection: ReviewDetail = {
  review,
  effectiveState: 'pending_review',
  currentSources: [
    {
      sourceRecordId: ids.record,
      evidenceVersion: 'test-version',
      snapshot: { geometry: candidate.geometry },
      geometry: null,
      geometryValid: true,
      geometryType: 'POINT',
    },
  ],
  inspectedSources: [],
  conflicts: [],
  history: [],
  historyLimit: 100,
}
export const evidenceRow = {
  id: ids.record,
  external_id: '12345',
  external_element_type: 'way',
  raw_data: { tags: { amenity: 'parking', fee: 'no', access: 'yes' } },
  geometry_error: null,
  geometry: candidate.geometry,
  dedicated_classification: {
    fee: 'free',
    access: 'public',
    eligibility: 'free_candidate',
    qualityFlags: [],
  },
  roadside_classification: null,
  side: null,
  active: null,
  evidence_version: 'test-version',
  name: 'OpenStreetMap',
  attribution: '© OpenStreetMap contributors',
  license_name: 'ODbL',
  license_url: 'https://www.openstreetmap.org/copyright',
  source_url: 'https://www.openstreetmap.org',
}
export const source: Source = {
  id: ids.source,
  name: 'OpenStreetMap',
  sourceType: 'osm',
  attribution: '© OpenStreetMap contributors',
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
export const dashboard = {
  scope: 'backend_inventory',
  canonicalSpots: 5,
  publishedSpots: 2,
  pendingReviews: 3,
  reviewStates: { pending_review: 3 },
  capabilities: { behavioralAnalytics: false, communitySubmissions: false },
}
export function page<T>(data: T[], offset = 0, total = data.length, limit = 25) {
  return { data, pagination: { limit, offset, total } }
}
export const testEvidence: Evidence = {
  method: 'authoritative_document',
  checkedAt: '2026-01-01T00:00:00Z',
  references: [
    {
      kind: 'document',
      reference: 'urn:freepark:test:document-1',
      description: 'Synthetic description for automated tests only.',
    },
  ],
  fee: {
    value: 'unknown',
    statement: 'Synthetic fee finding for automated tests only.',
    references: [0],
  },
  access: {
    value: 'unknown',
    statement: 'Synthetic access finding for automated tests only.',
    references: [0],
  },
  availability: {
    value: 'unknown',
    statement: 'Synthetic availability finding for automated tests only.',
    references: [0],
  },
  physicalLocation: {
    value: 'uncertain',
    statement: 'Synthetic location finding for automated tests only.',
    references: [0],
  },
  restrictions: {
    maxStayMinutes: null,
    parkingDiscRequired: false,
    timeConditions: [],
    vehicleConditions: [],
  },
  resolutions: [],
  justification: 'Synthetic evidence justification for automated tests only.',
}
export function mockBackend(url: string | URL | Request) {
  const u = new URL(String(url), 'http://127.0.0.1')
  const path = u.pathname.replace('/api/admin/v1', '')
  let data: unknown = {}
  if (path === '/me') data = member
  else if (path === '/free-parking/summary') data = discoverySummary
  else if (path === '/free-parking')
    data = {
      scope: 'admin_source_reported',
      ...page(
        [discoveryItem],
        Number(u.searchParams.get('offset') || 0),
        1,
        Number(u.searchParams.get('limit') || 25),
      ),
    }
  else if (path === '/dashboard') data = dashboard
  else if (path === '/candidates')
    data = page(
      [],
      Number(u.searchParams.get('offset') || 0),
      0,
      Number(u.searchParams.get('limit') || 25),
    )
  else if (path.startsWith('/candidates/'))
    data = { kind: candidate.kind, id: candidate.id, evidence: evidenceRow, observations: [] }
  else if (path.endsWith('/evidence')) data = { data: evidenceRow }
  else if (path.endsWith('/matches'))
    data = {
      identityConfirmed: false,
      warning: 'Proximity does not confirm identity.',
      ...page([]),
    }
  else if (path === `/reviews/${ids.review}`) data = inspection
  else if (path.endsWith('/audit'))
    data = page([
      {
        id: ids.audit,
        reviewId: ids.review,
        actorId: ids.user,
        actorOrigin: 'authenticated_admin',
        action: 'create',
        previousState: null,
        newState: { version: 7 },
        reason: 'A synthetic reason for automated testing only.',
        evidence: {},
        createdAt: '2026-01-01T00:00:00Z',
      },
    ])
  else if (path === '/sources') data = page([source])
  else if (path.endsWith('/imports') || path === '/geometry-errors') data = page([])
  else if (path === '/comparisons')
    data = {
      distanceMeters: 15,
      limit: 25,
      offset: 0,
      coverage: { validCityParkingFeatures: 0, scope: 'Imported City parking-place features' },
      hasMore: false,
      nextOffset: null,
      countsInPage: {},
      unmatchedWithinRadius: [],
      pairs: [],
      limitations: ['Proximity only.'],
    }
  else if (path.includes('/api/parking-spots')) data = { scope: 'published', ...page([], 0, 0, 25) }
  return Response.json(data)
}
