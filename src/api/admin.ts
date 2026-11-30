import { z } from 'zod'
import * as c from './adminContract'
import { candidateFilterSchema, pageInputSchema } from './reviewValidation'
import type { CandidateFilters } from './reviewValidation'
import { discoveryFilters, discoveryResponse, discoverySummary } from './discovery'
import type { DiscoveryFilters } from './discovery'

export const memberSchema = z
  .object({ issuer: z.string(), subject: z.uuid(), role: z.enum(['admin', 'read_only']) })
  .strict()
export type Member = z.infer<typeof memberSchema>
export type Candidate = z.infer<typeof c.candidateItem>
export type ReviewDetail = z.infer<typeof c.reviewDetail>
export type Review = z.infer<typeof c.reviewRow>
export type Source = z.infer<typeof c.sourceItem>
export type CandidateInspection = z.infer<typeof c.candidateDetail> | ReviewDetail
export type Action =
  'evidence' | 'geometry' | 'decision' | 'approve' | 'publish' | 'unpublish' | 'retire'
const bodies = {
  evidence: c.evidenceBody,
  geometry: c.geometryBody,
  decision: c.decisionBody,
  approve: c.approvalBody,
  publish: c.mutationBody,
  unpublish: c.mutationBody,
  retire: c.mutationBody,
}
export type ActionBodies = { [K in Action]: z.input<(typeof bodies)[K]> }
const messages: Record<number, string> = {
  400: 'Invalid request. Check the entered values.',
  401: 'Your session has expired. Sign in again.',
  403: 'Your account no longer has permission for this operation.',
  404: 'This resource is unavailable.',
  409: 'The review or its sources changed. Reload it and reconsider your action.',
  422: 'The evidence or publication policy rejected this operation.',
  429: 'Too many requests. Wait before trying again.',
  500: 'The backend encountered an unexpected error.',
}
export class AdminError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message)
    this.name = 'AdminError'
  }
}
export function adminOrigin(
  value = import.meta.env.VITE_ADMIN_API_BASE_URL || 'http://127.0.0.1:3001',
) {
  const url = new URL(value)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    !(
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))
    )
  )
    throw new AdminError('Configure VITE_ADMIN_API_BASE_URL as an HTTPS or local HTTP origin.')
  return `${url.origin}/api/admin/v1`
}
type Access = {
  token: () => Promise<string>
  canMutate: () => boolean
  epoch: () => number
  lost: (status: 401 | 403) => void
}
const id = (value: string) => z.uuid().parse(value)
export function createAdminApi(access: Access, base = adminOrigin()) {
  async function request<T>(
    path: string,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
    body?: unknown,
  ): Promise<T> {
    const epoch = access.epoch()
    if (body !== undefined && !access.canMutate()) throw new AdminError(messages[403], 403)
    try {
      const token = await access.token()
      if (access.epoch() !== epoch)
        throw new AdminError('The account changed. Reload the current view.')
      const response = await fetch(`${base}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'omit',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
          : AbortSignal.timeout(15000),
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      if (access.epoch() !== epoch)
        throw new AdminError('The account changed. Reload the current view.')
      if (!response.ok) {
        let message = messages[response.status] || 'The backend could not process this request.'
        if (response.status === 422) {
          const safe = c.errorResponse.safeParse(await response.json().catch(() => null))
          if (
            safe.success &&
            safe.data.code === 'INVALID_REVIEW' &&
            safe.data.message.length <= 4000
          )
            message = safe.data.message
        }
        if (response.status === 401 || response.status === 403) access.lost(response.status)
        throw new AdminError(message, response.status)
      }
      const result = schema.safeParse(await response.json())
      if (!result.success)
        throw new AdminError('The backend response does not match the admin API contract.')
      if (access.epoch() !== epoch)
        throw new AdminError('The account changed. Reload the current view.')
      return result.data
    } catch (error) {
      if (error instanceof AdminError || signal?.aborted) throw error
      throw new AdminError(
        body === undefined
          ? 'Cannot reach the admin API. Check the backend and allowed browser origin.'
          : 'The operation could not be confirmed. Reload the review and inspect its audit history before submitting another action.',
      )
    }
  }
  function query(value: Record<string, unknown>) {
    return new URLSearchParams(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)]),
    ).toString()
  }
  const paging = (offset = 0, limit = 25) => pageInputSchema.parse({ offset, limit })
  let discoveryPending: Promise<void> = Promise.resolve()
  function discoveryRead<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
    const owner = access.epoch()
    const result = discoveryPending.then(async () => {
      signal?.throwIfAborted()
      if (access.epoch() !== owner)
        throw new AdminError('The account changed. Reload the current view.')
      // Aborting fetch does not cancel PostgreSQL work. Let an active bounded GET
      // finish before starting another discovery scan; discard canceled results.
      const data = await request(path, schema)
      signal?.throwIfAborted()
      return data
    })
    discoveryPending = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }
  return {
    contextVersion: () => access.epoch(),
    me: (signal?: AbortSignal) => request('/me', memberSchema, signal),
    freeParking: (filters: DiscoveryFilters, signal?: AbortSignal) =>
      discoveryRead(
        `/free-parking?${query(discoveryFilters.parse(filters))}`,
        discoveryResponse,
        signal,
      ),
    freeParkingSummary: (filters: DiscoveryFilters, signal?: AbortSignal) =>
      discoveryRead(
        `/free-parking/summary?${query(discoveryFilters.parse(filters))}`,
        discoverySummary,
        signal,
      ),
    candidates: (filters: CandidateFilters, signal?: AbortSignal) =>
      request(
        `/candidates?${query(candidateFilterSchema.parse(filters))}`,
        c.paged(c.candidateItem),
        signal,
      ),
    candidate: (kind: Candidate['kind'], candidateId: string, signal?: AbortSignal) =>
      request(
        `/candidates/${c.candidateKind.parse(kind)}/${id(candidateId)}`,
        z.union([c.candidateDetail, c.reviewDetail]),
        signal,
      ),
    evidence: (sourceId: string, observationId?: string, signal?: AbortSignal) =>
      request(
        `/sources/${id(sourceId)}/evidence?${query({ observationId: observationId ? id(observationId) : undefined })}`,
        z.object({ data: c.evidenceRow }).strict(),
        signal,
      ),
    matches: (sourceId: string, offset = 0, distance = 15, signal?: AbortSignal) =>
      request(
        `/sources/${id(sourceId)}/matches?${query({ ...paging(offset), distance: z.number().min(1).max(50).parse(distance) })}`,
        c.matchesResponse,
        signal,
      ),
    review: (reviewId: string, signal?: AbortSignal) =>
      request(`/reviews/${id(reviewId)}`, c.reviewDetail, signal),
    audit: (reviewId: string, offset = 0, signal?: AbortSignal, limit = 25) =>
      request(
        `/reviews/${id(reviewId)}/audit?${query(paging(offset, limit))}`,
        c.paged(c.auditItem),
        signal,
      ),
    dashboard: (signal?: AbortSignal) => request('/dashboard', c.dashboardResponse, signal),
    sources: (offset = 0, signal?: AbortSignal) =>
      request(`/sources?${query(paging(offset))}`, c.paged(c.sourceItem), signal),
    imports: (sourceId: string, offset = 0, signal?: AbortSignal) =>
      request(
        `/sources/${id(sourceId)}/imports?${query(paging(offset))}`,
        c.paged(c.importItem),
        signal,
      ),
    geometryErrors: (offset = 0, signal?: AbortSignal) =>
      request(`/geometry-errors?${query(paging(offset))}`, c.paged(c.geometryErrorItem), signal),
    comparisons: (offset = 0, distanceMeters = 15, signal?: AbortSignal) =>
      request(
        `/comparisons?${query({ ...paging(offset), distanceMeters: z.number().min(1).max(50).parse(distanceMeters) })}`,
        c.comparisonResponse,
        signal,
      ),
    create: (body: z.input<typeof c.createReviewBody>) =>
      request(
        '/reviews',
        z.object({ data: c.reviewRow }).strict(),
        undefined,
        c.createReviewBody.parse(body),
      ),
    act: <K extends Action>(reviewId: string, action: K, body: ActionBodies[K]) =>
      request(
        `/reviews/${id(reviewId)}/${action}`,
        z.object({ data: c.reviewRow }).strict(),
        undefined,
        bodies[action].parse(body),
      ),
  }
}
export type AdminApi = ReturnType<typeof createAdminApi>
