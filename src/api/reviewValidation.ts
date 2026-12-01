import { z } from 'zod'

// Mirrors Phase 5.3B.1 parking-review policy/service input contracts.
export const reasonSchema = z.string().trim().min(20).max(4000)
const explanation = z.string().trim().min(30).max(4000)
const reference = z
  .object({
    kind: z.enum(['document', 'photo']),
    reference: z
      .string()
      .min(8)
      .max(2000)
      .refine((value) => {
        if (value.startsWith('urn:')) return /^urn:[a-z0-9][a-z0-9:._/-]+$/i.test(value)
        try {
          const url = new URL(value)
          return url.protocol === 'https:' && !url.username && !url.password
        } catch {
          return false
        }
      }, 'Use a credential-free HTTPS URL or a stable urn reference.'),
    description: explanation,
  })
  .strict()
const cited = <T extends z.ZodType>(value: T) =>
  z
    .object({
      value,
      statement: explanation,
      references: z.array(z.number().int().nonnegative()).max(20),
    })
    .strict()
export const evidenceSchema = z
  .object({
    method: z.enum([
      'on_site_signage',
      'authoritative_document',
      'developer_test',
      'admin_confirmation',
    ]),
    checkedAt: z.iso.datetime({ offset: true }),
    nextReviewAt: z.iso.datetime({ offset: true }).optional(),
    references: z.array(reference).max(20),
    fee: cited(z.enum(['free', 'paid', 'conditional', 'unknown'])),
    access: cited(
      z.enum(['public', 'private', 'customers', 'permit_only', 'restricted', 'unknown']),
    ),
    availability: cited(z.enum(['unconditional', 'conditional', 'prohibited', 'unknown'])),
    physicalLocation: cited(z.enum(['exact', 'uncertain'])),
    restrictions: z
      .object({
        maxStayMinutes: z.number().int().positive().nullable(),
        parkingDiscRequired: z.boolean(),
        timeConditions: z.array(z.string().min(1).max(1000)).max(20),
        vehicleConditions: z.array(z.string().min(1).max(1000)).max(20),
      })
      .strict(),
    resolutions: z
      .array(
        z
          .object({
            conflictId: z.string().min(1).max(200),
            explanation,
            references: z.array(z.number().int().nonnegative()).max(20),
          })
          .strict(),
      )
      .max(100),
    justification: explanation,
  })
  .strict()
  .superRefine((e, ctx) => {
    if (e.method !== 'admin_confirmation' && !e.references.length)
      ctx.addIssue({ code: 'custom', message: 'A photo or document reference is required.' })
    for (const finding of [e.fee, e.access, e.availability, e.physicalLocation, ...e.resolutions]) {
      if (e.method !== 'admin_confirmation' && !finding.references.length)
        ctx.addIssue({ code: 'custom', message: 'Each finding requires a cited reference.' })
      if (finding.references.some((index) => index >= e.references.length))
        ctx.addIssue({ code: 'custom', message: 'Evidence reference index is out of range.' })
    }
  })
export type Evidence = z.infer<typeof evidenceSchema>
export const sourceRefSchema = z
  .object({ sourceRecordId: z.uuid(), observationId: z.uuid().optional() })
  .strict()
export const commandSchema = z
  .object({
    reviewId: z.uuid(),
    expectedVersion: z.number().int().positive(),
    reason: reasonSchema,
  })
  .strict()
const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const ring = z.array(position).min(4)
export const correctedGeometrySchema = z
  .discriminatedUnion('type', [
    z.object({ type: z.literal('Point'), coordinates: position }).strict(),
    z.object({ type: z.literal('Polygon'), coordinates: z.array(ring).min(1) }).strict(),
    z
      .object({
        type: z.literal('MultiPolygon'),
        coordinates: z.array(z.array(ring).min(1)).min(1),
      })
      .strict(),
  ])
  .superRefine((geometry, ctx) => {
    const rings =
      geometry.type === 'Point'
        ? []
        : geometry.type === 'Polygon'
          ? geometry.coordinates
          : geometry.coordinates.flat()
    if (rings.some((r) => r[0][0] !== r.at(-1)![0] || r[0][1] !== r.at(-1)![1]))
      ctx.addIssue({ code: 'custom', message: 'Polygon rings must be closed.' })
    if (JSON.stringify(geometry).length > 100000)
      ctx.addIssue({ code: 'custom', message: 'Geometry exceeds 100,000 characters.' })
  })
export const pageInputSchema = z
  .object({
    limit: z.number().int().min(1).max(100).default(25),
    offset: z.number().int().min(0).max(10000).default(0),
  })
  .strict()
export const candidateFilterSchema = pageInputSchema
  .extend({
    kind: z.enum(['osm_dedicated', 'osm_roadside', 'city', 'review']).optional(),
    sourceType: z.enum(['osm', 'helsinki_api', 'community', 'other']).optional(),
    sourceId: z.uuid().optional(),
    eligibility: z
      .enum([
        'free_candidate',
        'conditional_candidate',
        'needs_review',
        'excluded',
        'verified',
        'published',
        'pending_review',
        'needs_more_evidence',
        'rejected',
        'recheck_required',
      ])
      .optional(),
    bbox: z
      .tuple([
        z.number().min(-180).max(180),
        z.number().min(-90).max(90),
        z.number().min(-180).max(180),
        z.number().min(-90).max(90),
      ])
      .refine(([w, s, e, n]) => w < e && s < n && (e - w) * (n - s) <= 1)
      .optional(),
    lon: z.number().min(-180).max(180).optional(),
    lat: z.number().min(-90).max(90).optional(),
    radius: z.number().min(50).max(5000).optional(),
  })
  .superRefine((q, ctx) => {
    const count = [q.lon, q.lat, q.radius].filter((v) => v !== undefined).length
    if ((count !== 0 && count !== 3) || (count && q.bbox))
      ctx.addIssue({ code: 'custom', message: 'Choose bounds or a complete radius search.' })
  })
export type CandidateFilters = z.input<typeof candidateFilterSchema>
