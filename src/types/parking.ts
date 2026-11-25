import { z } from 'zod'
import type { Geometry } from 'geojson'

const position = z
  .array(z.number().finite())
  .min(2)
  .max(3)
  .refine(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90)
const line = z.array(position).min(2)
const ring = z.array(position).min(4)
export const geometrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Point'), coordinates: position }),
  z.object({ type: z.literal('MultiPoint'), coordinates: z.array(position) }),
  z.object({ type: z.literal('LineString'), coordinates: line }),
  z.object({ type: z.literal('MultiLineString'), coordinates: z.array(line) }),
  z.object({ type: z.literal('Polygon'), coordinates: z.array(ring) }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring)) }),
])
const sourceSchema = z.object({
  name: z.string(),
  attribution: z.string().nullable(),
  licenseName: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  sourceUrl: z.string().nullable(),
})
const restrictionsSchema = z.object({
  maxStayMinutes: z.number().positive().nullable(),
  parkingDiscRequired: z.boolean().nullable(),
  openingHours: z.unknown(),
  availability: z.enum(['always', 'scheduled', 'unknown']),
  conditionalRules: z.array(z.unknown()),
  originalExpressions: z.record(z.string(), z.string()),
  durations: z.array(z.unknown()),
  schedules: z.array(z.unknown()),
  legacyConditions: z.array(z.unknown()),
  vehicleRestrictions: z.record(z.string(), z.string()),
})
export const publicSpotSchema = z.object({
  id: z.uuid(),
  kind: z.literal('parking_spot'),
  parkingType: z.enum([
    'unknown',
    'street',
    'surface',
    'multi_storey',
    'underground',
    'park_and_ride',
    'other',
  ]),
  feeStatus: z.literal('free'),
  accessStatus: z.literal('public'),
  eligibilityStatus: z.literal('eligible'),
  publicationStatus: z.literal('published'),
  verificationStatus: z.literal('verified'),
  lastVerifiedAt: z.iso.datetime(),
  distanceMeters: z.number().nonnegative().optional(),
  geometry: geometrySchema,
  restrictions: restrictionsSchema,
  sources: z.array(sourceSchema),
})
export const searchResponseSchema = z.object({
  scope: z.literal('published'),
  data: z.array(publicSpotSchema),
  pagination: z.object({
    limit: z.number().int().min(1).max(100),
    offset: z.number().int().min(0).max(10000),
    total: z.number().int().nonnegative(),
  }),
})
export type PublicSpot = z.infer<typeof publicSpotSchema>
export type ParkingTab = 'Candidates' | 'Under review' | 'Published' | 'Rejected'
export type ParkingRecord = {
  id: string
  name: string
  source: string
  externalId: string | null
  category: string
  fee: string | null
  access: string | null
  eligibility: string
  verification: string
  tab: ParkingTab
  lastUpdated: string | null
  lastVerified: string | null
  geometry: Geometry | null
  side: string | null
  maxStay: number | null
  disc: boolean | null
  conditions: Record<string, unknown> | null
  qualityFlags: string[] | null
  attribution: string | null
  synthetic: boolean
}
export function toParkingRecord(spot: PublicSpot): ParkingRecord {
  return {
    id: spot.id,
    name: `Parking ${spot.id.slice(0, 8)}`,
    source: spot.sources.map((s) => s.name).join(', ') || 'Not provided',
    externalId: null,
    category: spot.parkingType.replaceAll('_', ' '),
    fee: spot.feeStatus,
    access: spot.accessStatus,
    eligibility: spot.eligibilityStatus,
    verification: spot.verificationStatus,
    tab: 'Published',
    lastUpdated: null,
    lastVerified: spot.lastVerifiedAt,
    geometry: spot.geometry as Geometry,
    side: null,
    maxStay: spot.restrictions.maxStayMinutes,
    disc: spot.restrictions.parkingDiscRequired,
    conditions: spot.restrictions,
    qualityFlags: null,
    attribution:
      spot.sources
        .map((s) => [s.name, s.attribution, s.licenseName].filter(Boolean).join(' · '))
        .join('; ') || null,
    synthetic: false,
  }
}
