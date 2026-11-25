import { describe, expect, it } from 'vitest'
import { demoRecords, filterCandidates } from './fixtures'
const filters = { tab: 'Candidates', search: '', source: 'all', status: 'all', sort: 'name-asc' }
describe('candidate fixtures', () => {
  it('combines search, source, status and tab filters', () => {
    const results = filterCandidates(demoRecords, {
      ...filters,
      search: 'dedicated',
      source: 'OpenStreetMap',
      status: 'free candidate',
    })
    expect(results.length).toBeGreaterThan(0)
    expect(
      results.every(
        (r) =>
          r.name.includes('dedicated') &&
          r.source === 'OpenStreetMap' &&
          r.eligibility === 'free candidate' &&
          r.tab === 'Candidates',
      ),
    ).toBe(true)
    expect(filterCandidates(demoRecords, { ...filters, search: 'no such location' })).toHaveLength(
      0,
    )
  })
  it('sorts without changing fixture order and preserves side-specific facts', () => {
    const original = demoRecords.map((r) => r.id)
    const ascending = filterCandidates(demoRecords, filters)
    const descending = filterCandidates(demoRecords, { ...filters, sort: 'name-desc' })
    expect(descending.map((r) => r.id)).toEqual(ascending.map((r) => r.id).reverse())
    expect(demoRecords.map((r) => r.id)).toEqual(original)
    expect(
      demoRecords.filter((r) => r.category === 'street side').every((r) => r.side !== null),
    ).toBe(true)
  })
  it('labels every record synthetic and never invents parking coordinates', () => {
    expect(
      demoRecords.every(
        (r) =>
          r.synthetic &&
          r.id.startsWith('synthetic-') &&
          r.geometry === null &&
          r.externalId?.startsWith('fixture:'),
      ),
    ).toBe(true)
    expect(demoRecords.some((r) => r.tab === 'Published')).toBe(false)
  })
})
