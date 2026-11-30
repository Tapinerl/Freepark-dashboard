import { z } from 'zod'
import { geometrySchema } from '../types/parking'
import { pagination } from './adminContract'
import { candidateFilterSchema, pageInputSchema } from './reviewValidation'

// Response fields mirror backend services/free-parking-discovery/contract.ts.
const attributionSchema = z.object({
  name: z.string(),
  attribution: z.string().nullable(),
  licenseName: z.string().nullable(),
  licenseUrl: z.string().nullable(),
  sourceUrl: z.string().nullable(),
})
export const discoveryFilters = pageInputSchema
  .extend({
    source: z.enum(['all', 'osm_dedicated', 'osm_roadside']).default('all'),
    sourceId: z.uuid().optional(),
    fee: z.enum(['all', 'unconditional', 'conditional']).default('all'),
    access: z
      .enum(['all', 'public', 'customers', 'private', 'permit_restricted', 'unknown', 'permissive'])
      .default('all'),
    duration: z.enum(['any', 'known', 'unknown', 'unlimited']).default('any'),
    minStayMinutes: z.number().int().positive().max(2147483647).optional(),
    maxStayMinutes: z.number().int().positive().max(2147483647).optional(),
    bbox: candidateFilterSchema.shape.bbox,
    lon: candidateFilterSchema.shape.lon,
    lat: candidateFilterSchema.shape.lat,
    radius: candidateFilterSchema.shape.radius,
  })
  .superRefine((q, ctx) => {
    const map = candidateFilterSchema.safeParse({
      bbox: q.bbox,
      lon: q.lon,
      lat: q.lat,
      radius: q.radius,
    })
    if (!map.success)
      for (const issue of map.error.issues)
        ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message })
    if (
      q.minStayMinutes !== undefined &&
      q.maxStayMinutes !== undefined &&
      q.minStayMinutes > q.maxStayMinutes
    )
      ctx.addIssue({ code: 'custom', message: 'Minimum stay must not exceed maximum stay.' })
    if (
      ['unknown', 'unlimited'].includes(q.duration) &&
      (q.minStayMinutes !== undefined || q.maxStayMinutes !== undefined)
    )
      ctx.addIssue({
        code: 'custom',
        message: 'A minute range requires a known finite baseline maximum stay.',
      })
  })
export type DiscoveryFilters = z.input<typeof discoveryFilters>
export type DiscoveryItem = z.infer<typeof discoveryItem>
const expression = z.object({ key: z.string(), value: z.string() }).strict()
const schedule = z
  .object({
    raw: z.string(),
    supported: z.boolean(),
    timezone: z.literal('Europe/Helsinki'),
    intervals: z.array(z.tuple([z.number(), z.number()])),
  })
  .strict()
const durationRule = z
  .object({
    key: z.string(),
    raw: z.string(),
    status: z.enum(['parsed', 'unlimited', 'ambiguous', 'unsupported']),
    minutes: z.number().int().positive().nullable(),
    conditional: z.boolean(),
    schedule: schedule.nullable(),
  })
  .strict()
const rule = z
  .object({ key: z.string(), raw: z.string(), value: z.string(), supported: z.boolean(), schedule })
  .strict()
export const discoveryItem = z
  .object({
    id: z.string(),
    sourceType: z.enum(['osm_dedicated', 'osm_roadside']),
    sourceRecordId: z.uuid(),
    externalElementType: z.string(),
    externalId: z.string(),
    observationId: z.uuid().nullable(),
    side: z.enum(['left', 'right']).nullable(),
    feeCategory: z.enum(['unconditional', 'conditional', 'ambiguous']),
    sourceReportedFeeStatus: z.enum(['free', 'conditional', 'ambiguous']),
    freeParkingConditions: z.array(expression),
    access: z.enum([
      'public',
      'customers',
      'private',
      'permit_only',
      'restricted_other',
      'unknown',
      'permissive',
    ]),
    maxStayMinutes: z.number().int().positive().nullable(),
    durationStatus: z.enum(['known', 'unknown', 'unlimited']),
    durationRules: z.array(durationRule),
    parkingDiscRequired: z.boolean().nullable(),
    unnormalizedDurationEvidence: z.array(expression).max(32),
    timeRestrictions: z
      .object({
        openingHours: schedule.nullable(),
        conditionalRules: z.array(rule),
        schedules: z.array(z.object({ key: z.string(), schedule }).strict()),
        legacyConditions: z.array(
          z
            .object({
              key: z.string(),
              value: z.string(),
              defaultValue: z.string().nullable(),
              schedule: schedule.nullable(),
            })
            .strict(),
        ),
        parkingRules: z.array(
          z
            .object({
              key: z.string(),
              value: z.string(),
              schedule: schedule.nullable(),
              supported: z.boolean(),
            })
            .strict(),
        ),
      })
      .strict(),
    name: z.string().nullable(),
    address: z
      .object({
        street: z.string().nullable(),
        houseNumber: z.string().nullable(),
        city: z.string().nullable(),
        postcode: z.string().nullable(),
        full: z.string().nullable(),
      })
      .strict(),
    geometry: geometrySchema.nullable(),
    geometryMeaning: z.enum(['source_feature', 'approximate_road_centerline']),
    parkingAvailability: z.string().nullable(),
    originalClassification: z
      .object({ eligibility: z.string(), fee: z.string(), access: z.string() })
      .strict()
      .nullable(),
    reviews: z
      .array(z.object({ id: z.uuid(), state: z.string(), effectiveState: z.string() }).strict())
      .max(5),
    additionalReviews: z.boolean(),
    attribution: attributionSchema,
    qualityFlags: z.array(z.string()),
    evidenceUrl: z.string(),
  })
  .strict()
export const discoveryResponse = z
  .object({
    scope: z.literal('admin_source_reported'),
    data: z.array(discoveryItem).max(100),
    pagination,
  })
  .strict()
const count = z.number().int().nonnegative()
const breakdown = z
  .object({
    total: count,
    access: z
      .object({
        public: count,
        customers: count,
        private: count,
        permitRestricted: count,
        unknown: count,
        permissive: count,
      })
      .strict(),
    duration: z.object({ known: count, unknown: count, unlimited: count }).strict(),
    fee: z.object({ unconditional: count, conditional: count, ambiguous: count }).strict(),
    knownDurationByAccess: z
      .object({
        public: count,
        customers: count,
        private: count,
        permitRestricted: count,
        unknown: count,
        permissive: count,
      })
      .strict(),
  })
  .strict()
export const discoverySummary = z
  .object({
    scope: z.literal('admin_source_reported'),
    dedicatedFacilities: breakdown,
    roadsideSides: breakdown,
    roadsideWays: z
      .object({
        withMatchingSides: count,
        withKnownDurationSide: count,
        withUnknownDurationSide: count,
        withPublicSide: count,
        withCustomerSide: count,
        withPrivateOrPermitRestrictedSide: count,
        withUnknownAccessSide: count,
        withConditionalFreeSide: count,
      })
      .strict(),
    measurementNote: z.string(),
  })
  .strict()
