import type { ParkingRecord } from '../types/parking'

// Synthetic classification cases inspired by backend test/review-fixtures.ts and
// test/parking-classification-fixtures.ts. No imported source IDs or parking coordinates.
export const demoRecords: ParkingRecord[] = Array.from({ length: 17 }, (_, index) => {
  const n = index + 1
  const roadside = index % 3 === 1
  const city = index % 3 === 2
  const conflict = index % 4 === 3
  return {
    id: `synthetic-${n}`,
    name: `Synthetic ${roadside ? 'roadside' : city ? 'city feature' : 'dedicated area'} ${String(n).padStart(2, '0')}`,
    source: city ? 'City of Helsinki' : 'OpenStreetMap',
    externalId: `fixture:${city ? 'city' : 'osm'}:${n}`,
    category: roadside ? 'street side' : 'surface',
    fee: index % 5 === 0 ? null : 'free',
    access: conflict ? 'conflicting' : index % 5 === 1 ? null : 'public',
    eligibility: conflict ? 'needs review' : index % 5 === 0 ? 'unknown' : 'free candidate',
    verification: n > 14 ? 'rejected' : n > 11 ? 'under review' : 'unverified',
    tab: n > 14 ? 'Rejected' : n > 11 ? 'Under review' : 'Candidates',
    lastUpdated: '2026-01-15T10:00:00Z',
    lastVerified: null,
    geometry: null,
    side: roadside ? (index % 2 ? 'left' : 'right') : null,
    maxStay: index % 4 === 0 ? 240 : null,
    disc: index % 4 === 0 ? true : null,
    conditions: index % 4 === 0 ? { 'maxstay:conditional': '4 hours @ (06:00-24:00)' } : null,
    qualityFlags: conflict
      ? ['Conflicting access information']
      : index % 5 === 0
        ? ['Fee information missing']
        : [],
    attribution: 'Synthetic test fixture. No claim about an actual parking location.',
    synthetic: true,
  }
})
export type CandidateFilters = {
  tab: string
  search: string
  source: string
  status: string
  sort: string
}
export function filterCandidates(records: ParkingRecord[], filters: CandidateFilters) {
  const q = filters.search.trim().toLowerCase()
  return records
    .filter(
      (r) =>
        r.tab === filters.tab &&
        (!q || `${r.name} ${r.externalId} ${r.source}`.toLowerCase().includes(q)) &&
        (filters.source === 'all' || r.source === filters.source) &&
        (filters.status === 'all' || r.eligibility === filters.status),
    )
    .sort((a, b) =>
      filters.sort === 'name-desc' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name),
    )
}
