import { describe, expect, it, vi } from 'vitest'
import { getClassificationReport } from './analytics'
import { page } from '../test/adminFixture'
import type { AdminApi } from './admin'
describe('analytics units and denominators', () => {
  it('retains separate facility, roadside-side and City-feature units', async () => {
    const candidates = vi.fn(async ({ kind, eligibility }: { kind: string; eligibility: string }) =>
      page(
        [],
        0,
        kind === 'osm_dedicated'
          ? eligibility === 'free_candidate'
            ? 10
            : 2
          : kind === 'osm_roadside'
            ? 100
            : 50,
        1,
      ),
    )
    const groups = await getClassificationReport({ candidates } as unknown as AdminApi)
    expect(groups[0].counts.free_candidate).toBe(10)
    expect(groups[1].counts.free_candidate).toBe(100)
    expect(groups[2].counts.free_candidate).toBe(50)
    expect(groups.map((group) => group.unit)).toEqual([
      'parking facility representations',
      'logical sides of road ways',
      'parking-place features',
    ])
    expect(candidates).toHaveBeenCalledTimes(12)
    expect(
      candidates.mock.calls.every(([filter]) => (filter as { limit?: number }).limit === 1),
    ).toBe(true)
  })
})
