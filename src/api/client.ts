import { z } from 'zod'
import { publicSpotSchema, searchResponseSchema } from '../types/parking'

const configuredBase = import.meta.env.VITE_API_BASE_URL || '/backend'
function apiBase(value: string) {
  if (value === '/backend') return value
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    throw new Error(
      'VITE_API_BASE_URL must be /backend or a public HTTP(S) origin without credentials.',
    )
  return url.origin
}
const base = apiBase(configuredBase)
export class ApiError extends Error {
  status: number | undefined
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}
// Deliberately no generic write method. Paths are private and explicitly allowlisted.
async function read<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch(`${base}${path}`, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
        : AbortSignal.timeout(10000),
    })
    if (!response.ok)
      throw new ApiError(`The public API returned HTTP ${response.status}.`, response.status)
    const parsed = schema.safeParse(await response.json())
    if (!parsed.success)
      throw new ApiError('The API response did not match the published parking contract.')
    return parsed.data
  } catch (error) {
    if (error instanceof ApiError || signal?.aborted) throw error
    throw new ApiError(
      'Cannot reach the public API. Check the backend connection and origin configuration.',
    )
  }
}
export const SEARCH_AREA = { lat: 60.1699, lon: 24.9384, radius: 5000 } as const
export const SEARCH_AREA_LABEL = 'Within 5 km of Helsinki centre'
export function getPublishedSpots(offset = 0, limit = 10, signal?: AbortSignal) {
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > 10000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new Error('Invalid pagination')
  const params = new URLSearchParams({
    ...Object.fromEntries(Object.entries(SEARCH_AREA).map(([k, v]) => [k, String(v)])),
    limit: String(limit),
    offset: String(offset),
  })
  return read(`/api/parking-spots?${params}`, searchResponseSchema, signal)
}
export const getHealth = (signal?: AbortSignal) =>
  read('/health', z.object({ status: z.literal('ok') }), signal)
export function getPublishedDetail(id: string, signal?: AbortSignal) {
  if (!z.uuid().safeParse(id).success) throw new Error('Invalid parking identifier')
  return read(`/api/parking-spots/${id}`, z.object({ data: publicSpotSchema }), signal)
}
