import { describe, expect, it } from 'vitest'
import {
  durationInfo,
  locationInfo,
  matchesDuration,
  parseSourceDuration,
  verificationStage,
} from './parkingPresentation'
describe('source location descriptions', () => {
  it('extracts real address fields without inventing a city or house number', () => {
    expect(
      locationInfo({
        tags: {
          'addr:street': 'Testikatu',
          'addr:housenumber': '4',
          'addr:city': 'Helsinki',
          'addr:suburb': 'Kallio',
        },
      }),
    ).toMatchObject({ label: 'Testikatu 4, Helsinki', district: 'Kallio', approximate: false })
    expect(locationInfo({ tags: { name: 'A source road' } }, null, 'osm_roadside').label).toBe(
      'A source road',
    )
  })
  it('qualifies approximate areas and falls back to actual source coordinates', () => {
    expect(locationInfo({ tags: { 'addr:suburb': 'Kallio' } })).toMatchObject({
      label: 'Area: Kallio',
      approximate: true,
    })
    expect(
      locationInfo(
        {},
        {
          type: 'LineString',
          coordinates: [
            [24.94, 60.17],
            [24.95, 60.18],
          ],
        },
      ),
    ).toMatchObject({ label: '60.17000, 24.94000', street: null })
    expect(locationInfo({}, null).label).toBe('Location not provided')
  })
  it('reads City feature properties only when the source actually supplies them', () => {
    expect(locationInfo({ feature: { properties: { 'addr:street': 'City street' } } }).label).toBe(
      'City street',
    )
    expect(locationInfo({ feature: { properties: { luokka: 1, kesto: '2 h' } } }).street).toBeNull()
  })
})
describe('parking duration meaning', () => {
  it.each([
    ['30 min', '30 min'],
    ['1 h', '1 h'],
    ['2 hours', '2 h'],
    ['4 h', '4 h'],
    ['12 h', '12 h'],
    ['1 day', '24 h'],
  ])('parses %s using the backend unit rules', (raw, label) => {
    expect(durationInfo({}, { tags: { maxstay: raw } }).label).toBe(label)
  })
  it('keeps missing and bare numeric durations unknown', () => {
    expect(durationInfo({}).label).toBe('Unknown')
    expect(parseSourceDuration('120').kind).toBe('unknown')
    expect(durationInfo({ restrictions: { maxStayMinutes: null } }).kind).toBe('unknown')
  })
  it('requires an explicit unrestricted source statement', () => {
    expect(durationInfo({}, { tags: { maxstay: 'no' } }).label).toBe('No known time limit')
    expect(
      durationInfo({
        restrictions: { durations: [{ status: 'unlimited', conditional: false, schedule: null }] },
      }).kind,
    ).toBe('unrestricted')
    expect(
      durationInfo({
        restrictions: { durations: [{ status: 'unlimited', conditional: true, schedule: {} }] },
      }).kind,
    ).toBe('unknown')
  })
  it('retains conditions and disc requirements separately from the maximum stay', () => {
    const duration = durationInfo({
      restrictions: {
        maxStayMinutes: 120,
        parkingDiscRequired: true,
        originalExpressions: { 'fee:conditional': 'no @ (Su)' },
      },
    })
    expect(duration).toMatchObject({ label: '2 h', disc: true, conditional: true })
    expect(duration.conditions[0]).toContain('fee:conditional')
  })
  it('does not borrow another roadside side or override conflicts', () => {
    expect(durationInfo({}, { tags: { 'parking:right:maxstay': '2 h' } }, 'left').kind).toBe(
      'unknown',
    )
    expect(
      durationInfo(
        { qualityFlags: [{ code: 'CONFLICTING_MAXSTAY' }] },
        { tags: { maxstay: '2 h' } },
      ).kind,
    ).toBe('unknown')
  })
  it('keeps unknown durations out of every time-specific filter', () => {
    const unknown = durationInfo({}),
      twoHours = durationInfo({ maxStayMinutes: 120 }),
      unlimited = durationInfo({}, { tags: { maxstay: 'none' } })
    for (const filter of ['30', '120', '240', 'longer', 'unrestricted'] as const)
      expect(matchesDuration(unknown, filter)).toBe(false)
    expect(matchesDuration(twoHours, '120')).toBe(true)
    expect(matchesDuration(twoHours, '30')).toBe(false)
    expect(matchesDuration(unlimited, 'unrestricted')).toBe(true)
  })
  it('never labels unknown or excluded sources as claimed free', () => {
    expect(verificationStage('city', 'needs_review')).toBe('Unverified source')
    expect(verificationStage('osm_dedicated', 'excluded')).toBe('Unverified source')
    expect(verificationStage('osm_dedicated', 'free_candidate')).toBe('Claimed free — unverified')
    expect(verificationStage('review', 'verified', 'published')).toBe('Published')
  })
})
