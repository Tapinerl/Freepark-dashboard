import { z } from 'zod'
import { geometrySchema as geoJSON } from '../types/parking'
import {
  commandSchema,
  correctedGeometrySchema,
  reasonSchema,
  evidenceSchema,
  sourceRefSchema,
} from './reviewValidation'
// Response schemas mirrored from backend src/services/admin/contract.ts (Phase 5.3B.1).
// Imported source payloads and audit snapshots are intentionally JSON objects;
// their upstream keys are not an authorization or publication contract.
export const jsonObject = z.record(z.string(), z.json())
export const pagination = z
  .object({
    limit: z.number().int().min(1).max(100),
    offset: z.number().int().min(0).max(10000),
    total: z.number().int().nonnegative(),
  })
  .strict()
export const paged = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item).max(100), pagination }).strict()
export const candidateKind = z.enum(['osm_dedicated', 'osm_roadside', 'city', 'review'])
export const candidateItem = z
  .object({
    kind: candidateKind,
    id: z.uuid(),
    source_record_id: z.uuid(),
    observation_id: z.uuid().nullable(),
    eligibility: z.string(),
    publication_status: z.string().nullable(),
    source_id: z.uuid(),
    source_type: z.enum(['osm', 'helsinki_api', 'community', 'other']),
    evidence: jsonObject.nullable(),
    geometry: geoJSON.nullable(),
  })
  .strict()

export const createReviewBody = z
  .object({ sources: z.array(sourceRefSchema).min(1).max(10), reason: reasonSchema })
  .strict()
export const mutationBody = commandSchema.omit({ reviewId: true })
export const evidenceBody = mutationBody.extend({ evidence: evidenceSchema })
export const geometryBody = mutationBody
  .extend({ geometry: correctedGeometrySchema, justification: reasonSchema })
  .superRefine(({ geometry }, ctx) => {
    const rings =
      geometry.type === 'Point'
        ? []
        : geometry.type === 'Polygon'
          ? geometry.coordinates
          : geometry.coordinates.flat()
    if (rings.some((ring) => ring[0]![0] !== ring.at(-1)![0] || ring[0]![1] !== ring.at(-1)![1])) {
      ctx.addIssue({ code: 'custom', message: 'Polygon rings must be closed.' })
    }
  })
export const decisionBody = mutationBody.extend({
  state: z.enum([
    'pending_review',
    'needs_more_evidence',
    'verified',
    'rejected',
    'recheck_required',
  ]),
})
export const approvalBody = mutationBody.extend({ existingSpotId: z.uuid().optional() })
const date = z.iso.datetime({ offset: true })
export const reviewRow = z
  .object({
    id: z.uuid(),
    state: z.enum([
      'pending_review',
      'needs_more_evidence',
      'verified',
      'rejected',
      'recheck_required',
    ]),
    version: z.number().int().positive(),
    spotId: z.uuid().nullable(),
    primarySourceRecordId: z.uuid(),
    geometry: z.string().nullable(),
    geometryOrigin: z.enum(['source', 'reviewer_correction']),
    geometryJustification: z.string().nullable(),
    evidence: jsonObject.nullable(),
    lastVerifiedAt: date.nullable(),
    validUntil: date.nullable(),
    createdAt: date,
    updatedAt: date,
  })
  .strict()
export const auditItem = z
  .object({
    id: z.uuid(),
    reviewId: z.uuid(),
    actorId: z.string(),
    actorOrigin: z.string(),
    action: z.string(),
    previousState: jsonObject.nullable(),
    newState: jsonObject,
    reason: z.string(),
    evidence: jsonObject,
    createdAt: date,
  })
  .strict()
export const reviewDetail = z
  .object({
    review: reviewRow,
    effectiveState: z.string(),
    currentSources: z
      .array(
        z
          .object({
            sourceRecordId: z.uuid(),
            observationId: z.uuid().optional(),
            evidenceVersion: z.string(),
            snapshot: jsonObject,
            geometry: z.string().nullable(),
            geometryValid: z.boolean(),
            geometryType: z.string().nullable(),
          })
          .strict(),
      )
      .max(10),
    inspectedSources: z
      .array(
        z
          .object({
            reviewId: z.uuid(),
            sourceRecordId: z.uuid(),
            observationId: z.uuid().nullable(),
            evidenceVersion: z.string(),
            inspectedSnapshot: jsonObject,
          })
          .strict(),
      )
      .max(10),
    conflicts: z.array(
      z.object({ id: z.string(), sourceRecordId: z.uuid(), reason: z.string() }).strict(),
    ),
    history: z.array(auditItem).max(100),
    historyLimit: z.literal(100),
  })
  .strict()
export const evidenceRow = z
  .object({
    id: z.uuid(),
    external_id: z.string(),
    external_element_type: z.string(),
    raw_data: jsonObject,
    geometry_error: jsonObject.nullable(),
    geometry: geoJSON.nullable(),
    dedicated_classification: jsonObject.nullable(),
    roadside_classification: jsonObject.nullable(),
    side: z.enum(['left', 'right']).nullable(),
    active: z.boolean().nullable(),
    evidence_version: z.string().nullable(),
    name: z.string(),
    attribution: z.string().nullable(),
    license_name: z.string().nullable(),
    license_url: z.string().nullable(),
    source_url: z.string().nullable(),
  })
  .strict()
export const candidateDetail = z
  .object({
    kind: candidateKind.exclude(['review']),
    id: z.uuid(),
    evidence: evidenceRow,
    observations: z
      .array(
        z
          .object({
            id: z.uuid(),
            side: z.enum(['left', 'right']),
            active: z.boolean(),
            result: jsonObject,
          })
          .strict(),
      )
      .max(2),
  })
  .strict()
export const matchesResponse = z
  .object({
    identityConfirmed: z.literal(false),
    warning: z.string(),
    data: z
      .array(
        z
          .object({
            source_record_id: z.uuid(),
            source_type: z.enum(['osm', 'helsinki_api']),
            distance_meters: z.number(),
            city_evidence: jsonObject.nullable(),
            osm_evidence: jsonObject.nullable(),
          })
          .strict(),
      )
      .max(100),
    pagination,
  })
  .strict()
export const errorResponse = z
  .object({ status: z.literal('error'), code: z.string(), message: z.string() })
  .strict()

const count = z.number().int().nonnegative()
export const dashboardResponse = z
  .object({
    scope: z.literal('backend_inventory'),
    canonicalSpots: count,
    publishedSpots: count,
    pendingReviews: count,
    reviewStates: jsonObject,
    capabilities: z
      .object({ behavioralAnalytics: z.literal(false), communitySubmissions: z.literal(false) })
      .strict(),
  })
  .strict()
export const sourceItem = z
  .object({
    id: z.uuid(),
    name: z.string(),
    sourceType: z.string(),
    attribution: z.string().nullable(),
    licenseName: z.string().nullable(),
    licenseUrl: z.string().nullable(),
    sourceUrl: z.string().nullable(),
    sourceRecords: count,
    osmFacilities: count,
    osmRoadWays: count,
    logicalSides: count,
    classifiedFacilities: count,
    cityParkingFeatures: count,
    cityZoneFeatures: count,
    geometryErrors: count,
    lastSuccessfulImportAt: date.nullable(),
    latestImport: z
      .object({ id: z.uuid(), status: z.string(), startedAt: date, finishedAt: date.nullable() })
      .strict()
      .nullable(),
  })
  .strict()
export const importItem = z
  .object({
    id: z.uuid(),
    sourceId: z.uuid(),
    status: z.string(),
    startedAt: date,
    finishedAt: date.nullable(),
    layer: z.string().nullable(),
    recordsReceived: count,
    recordsCreated: count,
    recordsUpdated: count,
    recordsUnchanged: count,
    recordsInvalid: count,
    errorCodes: z.array(z.string()).max(20),
  })
  .strict()
export const geometryErrorItem = z
  .object({
    id: z.uuid(),
    sourceId: z.uuid(),
    externalId: z.string(),
    externalElementType: z.string(),
    geometryState: z.enum(['missing', 'invalid', 'empty', 'import_error']),
    errorCode: z.string().nullable(),
  })
  .strict()
export const comparisonResponse = z
  .object({
    distanceMeters: z.number(),
    limit: z.number().int().max(100),
    offset: z.number().int().max(10000),
    coverage: z.object({ validCityParkingFeatures: count, scope: z.string() }).strict(),
    hasMore: z.boolean(),
    nextOffset: z.number().int().nullable(),
    countsInPage: z.partialRecord(
      z.enum([
        'possible_match',
        'agreement',
        'fee_conflict',
        'access_conflict',
        'restriction_conflict',
        'insufficient_evidence',
        'unmatched_city',
        'unmatched_osm',
      ]),
      count,
    ),
    unmatchedWithinRadius: z.array(z.object({ kind: z.string(), count }).strict()).max(3),
    pairs: z
      .array(
        z
          .object({
            cityRecordId: z.uuid(),
            cityExternalId: z.string(),
            cityLayer: z.string(),
            osmRecordId: z.uuid(),
            osmExternalId: z.string(),
            osmElementType: z.string(),
            observationId: z.uuid().nullable(),
            osmKind: z.enum(['dedicated', 'roadside']),
            side: z.string().nullable(),
            distanceMeters: z.number(),
            cityOverlap: z.number(),
            osmOverlap: z.number(),
            city: jsonObject,
            osmFee: z.string(),
            osmAccess: z.string(),
            osmMaxStay: z.number().nullable(),
            osmConditional: z.boolean(),
            osmCurrent: z.boolean(),
            geometryCompatible: z.boolean(),
            localSegmentLength: z.number().nullable(),
            sideConsistent: z.boolean().nullable(),
            roadNameAgreement: z.boolean(),
            outcomes: z.array(z.string()),
            reasons: z.array(z.string()),
            identity: z.literal('unconfirmed'),
          })
          .strict(),
      )
      .max(100),
    limitations: z.array(z.string()),
  })
  .strict()
