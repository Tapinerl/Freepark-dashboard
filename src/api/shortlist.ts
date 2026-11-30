import { z } from 'zod'
import type { AdminApi, Candidate, Member } from './admin'
import { AdminError } from './admin'
import { candidateKey, geometrySchema } from '../types/parking'
import { durationInfo, geometryReference, object } from '../utils/parkingPresentation'
import { boundedMap } from '../utils/async'

const refSchema = z
  .object({
    kind: z.enum(['osm_dedicated', 'osm_roadside', 'city']),
    id: z.uuid(),
    source_record_id: z.uuid(),
    observation_id: z.uuid().nullable(),
    source_id: z.uuid(),
    source_type: z.enum(['osm', 'helsinki_api', 'community', 'other']),
  })
  .strict()
  .refine((ref) => ref.kind !== 'osm_roadside' || ref.observation_id === ref.id)
export type CandidateRef = z.infer<typeof refSchema>
const keySchema = z.string().regex(/^(osm_dedicated|osm_roadside|city):[0-9a-f-]{36}$/i)
const savedSchema = z
  .object({
    version: z.literal(1),
    initialized: z.boolean(),
    selected: z.array(refSchema).max(10),
    excluded: z.array(keySchema).max(1000),
    reviews: z.record(keySchema, z.uuid()).refine((value) => Object.keys(value).length <= 1000),
    nextPage: z.number().int().min(0).max(500),
  })
  .strict()
export type ShortlistState = z.infer<typeof savedSchema>
export const emptyShortlist = (): ShortlistState => ({
  version: 1,
  initialized: false,
  selected: [],
  excluded: [],
  reviews: {},
  nextPage: 0,
})
export const shortlistStorageKey = (member: Pick<Member, 'issuer' | 'subject'>) =>
  `freepark:shortlist:v1:${encodeURIComponent(member.issuer)}:${encodeURIComponent(member.subject)}`
export function readShortlist(key: string): { state: ShortlistState; warning: string } {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return { state: emptyShortlist(), warning: '' }
    const parsed = savedSchema.safeParse(JSON.parse(raw))
    return parsed.success
      ? { state: parsed.data, warning: '' }
      : {
          state: emptyShortlist(),
          warning:
            'Saved shortlist metadata could not be read. A new bounded selection will be shown.',
        }
  } catch {
    return {
      state: emptyShortlist(),
      warning: 'Browser storage is unavailable. This working set cannot survive a page reload.',
    }
  }
}
export function saveShortlist(key: string, state: ShortlistState): string {
  try {
    localStorage.setItem(key, JSON.stringify(savedSchema.parse(state)))
    return ''
  } catch {
    return 'Browser storage is unavailable. This working set cannot survive a page reload.'
  }
}
export function candidateRef(candidate: Candidate): CandidateRef {
  return refSchema.parse({
    kind: candidate.kind,
    id: candidate.id,
    source_record_id: candidate.source_record_id,
    observation_id: candidate.observation_id,
    source_id: candidate.source_id,
    source_type: candidate.source_type,
  })
}
export function removeShortlist(state: ShortlistState, key: string): ShortlistState {
  if (state.excluded.length >= 1000 && !state.excluded.includes(key))
    throw new Error(
      'The browser shortlist has reached its 1,000-exclusion limit. Existing exclusions were preserved.',
    )
  return {
    ...state,
    selected: state.selected.filter((row) => candidateKey(row) !== key),
    excluded: [...new Set([...state.excluded, key])],
  }
}
export function isFreeCandidate(candidate: Candidate) {
  return (
    candidate.kind !== 'review' &&
    candidate.eligibility === 'free_candidate' &&
    candidate.evidence?.fee === 'free' &&
    !['private', 'customers', 'permit_only', 'restricted'].includes(
      String(candidate.evidence?.access || ''),
    ) &&
    candidate.evidence?.conditional !== true &&
    !durationInfo(candidate.evidence).conditional &&
    !!candidate.geometry &&
    geometrySchema.safeParse(candidate.geometry).success
  )
}

// Six fixed cells cover the existing Helsinki map bounds. No random seed or full inventory fetch.
export const shortlistCells: [number, number, number, number][] = Array.from(
  { length: 6 },
  (_, index) => {
    const col = index % 3,
      row = Math.floor(index / 3)
    return [
      24.45 + col * 0.4,
      59.97 + row * 0.315,
      24.45 + (col + 1) * 0.4,
      59.97 + (row + 1) * 0.315,
    ]
  },
)
export async function sampleFreeCandidates(
  api: AdminApi,
  excluded: string[],
  existing: Candidate[] = [],
  page = 0,
  signal?: AbortSignal,
) {
  const pages = await boundedMap(shortlistCells, (bbox) =>
    api.candidates({ limit: 20, offset: page * 20, eligibility: 'free_candidate', bbox }, signal),
  )
  const unique = new Map<string, Candidate>()
  for (const response of pages)
    for (const row of response.data)
      if (isFreeCandidate(row) && !excluded.includes(candidateKey(row)))
        unique.set(candidateKey(row), row)
  const chosen = [...existing]
  const usedSources = new Set(chosen.map((row) => row.source_record_id))
  const options = [...unique.values()]
    .filter((row) => !usedSources.has(row.source_record_id))
    .sort((a, b) => candidateKey(a).localeCompare(candidateKey(b), 'en'))
  while (chosen.length < 10 && options.length) {
    let best = 0,
      bestDistance = -1
    for (let index = 0; index < options.length; index++) {
      const point = geometryReference(options[index].geometry)
      const distance =
        point && chosen.length
          ? Math.min(
              ...chosen.map((row) => {
                const other = geometryReference(row.geometry)
                return other ? ((point[0] - other[0]) * 0.5) ** 2 + (point[1] - other[1]) ** 2 : 0
              }),
            )
          : 0
      if (distance > bestDistance) {
        best = index
        bestDistance = distance
      }
    }
    const row = options.splice(best, 1)[0]
    if (usedSources.has(row.source_record_id)) continue
    usedSources.add(row.source_record_id)
    chosen.push(row)
  }
  return {
    rows: chosen,
    scanned: pages.reduce((n, p) => n + p.data.length, 0),
    hasMore: pages.some((p) => p.pagination.offset + p.pagination.limit < p.pagination.total),
  }
}
export async function restoreCandidate(
  api: AdminApi,
  ref: CandidateRef,
  signal?: AbortSignal,
): Promise<Candidate | null> {
  try {
    const detail = await api.candidate(ref.kind, ref.id, signal)
    if (
      !('evidence' in detail) ||
      detail.id !== ref.id ||
      detail.kind !== ref.kind ||
      detail.evidence.id !== ref.source_record_id
    )
      throw new AdminError('The saved candidate identity no longer matches its source.')
    const e = detail.evidence
    const classification =
      e.roadside_classification ||
      e.dedicated_classification ||
      object(object(e.raw_data.city).classification)
    const eligibility =
      ref.kind === 'city'
        ? classification.fee === 'free' &&
          classification.access === 'public' &&
          classification.conditional !== true
          ? 'free_candidate'
          : classification.fee === 'conditional'
            ? 'conditional_candidate'
            : 'needs_review'
        : typeof classification.eligibility === 'string'
          ? classification.eligibility
          : 'needs_review'
    return {
      ...ref,
      eligibility,
      publication_status: null,
      evidence: { ...classification, side: e.side },
      geometry: e.geometry,
    }
  } catch (error) {
    if (error instanceof AdminError && error.status === 404) return null
    throw error
  }
}
