import { beforeEach, describe, expect, it, vi } from 'vitest'
import { candidate, evidenceRow, ids, member, page } from '../test/adminFixture'
import { candidateKey } from '../types/parking'
import type { AdminApi, Candidate } from './admin'
import {
  candidateRef,
  emptyShortlist,
  isFreeCandidate,
  readShortlist,
  removeShortlist,
  restoreCandidate,
  sampleFreeCandidates,
  saveShortlist,
  shortlistCells,
  shortlistStorageKey,
} from './shortlist'
const pool: Candidate[] = Array.from({ length: 18 }, (_, i) => ({
  ...candidate,
  id: `30000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  source_record_id: `30000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  geometry: {
    type: 'Point',
    coordinates: [24.55 + (i % 6) * 0.15, 60.05 + Math.floor(i / 6) * 0.15],
  },
}))
beforeEach(() => localStorage.clear())
describe('bounded real-candidate working set', () => {
  it('selects ten stable distinct geographically spread records from backend responses', async () => {
    const candidates = vi.fn(async () => page(pool))
    const api = { candidates } as unknown as AdminApi
    const first = await sampleFreeCandidates(api, []),
      again = await sampleFreeCandidates(api, [])
    expect(first.rows).toHaveLength(10)
    expect(first.rows.map(candidateKey)).toEqual(again.rows.map(candidateKey))
    expect(new Set(first.rows.map((row) => row.source_record_id)).size).toBe(10)
    expect(first.rows.every((row) => pool.includes(row))).toBe(true)
    for (const [filter] of candidates.mock.calls as unknown as [Record<string, unknown>][])
      expect(filter).toMatchObject({ limit: 20, offset: 0, eligibility: 'free_candidate' })
    expect(candidates).toHaveBeenCalledTimes(shortlistCells.length * 2)
    const positions = first.rows.map(
      (row) => (row.geometry as { coordinates: number[] }).coordinates,
    )
    expect(new Set(positions.map((p) => p[1])).size).toBeGreaterThan(1)
  })
  it('never pads a small result or admits unknown, excluded or missing geometries', async () => {
    const rows = [
      pool[0],
      { ...pool[1], eligibility: 'excluded' },
      { ...pool[2], eligibility: 'needs_review' },
      { ...pool[3], evidence: { fee: 'unknown' } },
      { ...pool[4], geometry: null },
      { ...pool[5], evidence: { fee: 'paid' } },
      { ...pool[6], evidence: { fee: 'free', access: 'private' } },
      { ...pool[7], evidence: { fee: 'free', conditional: true } },
    ]
    const result = await sampleFreeCandidates(
      { candidates: async () => page(rows) } as unknown as AdminApi,
      [],
    )
    expect(result.rows).toEqual([pool[0]])
    expect(isFreeCandidate({ ...candidate, kind: 'review' })).toBe(false)
  })
  it('removes only metadata, remembers exclusions and replenishes without source mutations', async () => {
    const selected = (
      await sampleFreeCandidates({ candidates: async () => page(pool) } as unknown as AdminApi, [])
    ).rows
    const saved = { ...emptyShortlist(), initialized: true, selected: selected.map(candidateRef) }
    const removed = removeShortlist(saved, candidateKey(selected[0]))
    expect(removed.selected).toHaveLength(9)
    const next = await sampleFreeCandidates(
      { candidates: async () => page(pool) } as unknown as AdminApi,
      removed.excluded,
      selected.slice(1),
    )
    expect(next.rows).toHaveLength(10)
    expect(next.rows.map(candidateKey)).not.toContain(candidateKey(selected[0]))
    expect(next.rows.slice(0, 9)).toEqual(selected.slice(1))
  })
  it('persists only IDs/review links, isolates identities and reloads current facts', async () => {
    const key = shortlistStorageKey(member),
      other = shortlistStorageKey({ ...member, subject: '10000000-0000-4000-8000-000000000002' })
    const state = {
      ...emptyShortlist(),
      initialized: true,
      selected: [candidateRef(candidate)],
      reviews: { [candidateKey(candidate)]: ids.review },
    }
    expect(saveShortlist(key, state)).toBe('')
    expect(readShortlist(key).state).toEqual(state)
    expect(readShortlist(other).state.selected).toEqual([])
    const raw = localStorage.getItem(key)!
    for (const value of ['geometry', 'raw_data', 'access_token', 'fee', 'address'])
      expect(raw).not.toContain(value)
    const api = {
      candidate: vi.fn(async () => ({
        kind: candidate.kind,
        id: candidate.id,
        evidence: {
          ...evidenceRow,
          dedicated_classification: { fee: 'paid', access: 'private', eligibility: 'excluded' },
        },
        observations: [],
      })),
    } as unknown as AdminApi
    const restored = await restoreCandidate(api, state.selected[0])
    expect(restored?.eligibility).toBe('excluded')
    expect(restored?.evidence?.fee).toBe('paid')
    expect(isFreeCandidate(restored!)).toBe(false)
  })
  it('preserves earlier exclusions when the bounded local store is full', () => {
    const state = {
      ...emptyShortlist(),
      excluded: Array.from(
        { length: 1000 },
        (_, index) => `osm_dedicated:40000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      ),
      selected: [candidateRef(candidate)],
    }
    expect(() => removeShortlist(state, candidateKey(candidate))).toThrow('1,000-exclusion limit')
    expect(state.excluded).toHaveLength(1000)
    expect(state.selected).toHaveLength(1)
  })
  it('rejects persisted roadside references with a different observation identity', () => {
    const key = shortlistStorageKey(member)
    localStorage.setItem(
      key,
      JSON.stringify({
        ...emptyShortlist(),
        initialized: true,
        selected: [
          { ...candidateRef(candidate), kind: 'osm_roadside', observation_id: ids.review },
        ],
      }),
    )
    expect(readShortlist(key).warning).toContain('could not be read')
    expect(readShortlist(key).state.selected).toEqual([])
  })
})
