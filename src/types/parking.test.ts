import { describe, expect, it } from 'vitest'
import { publicSpotSchema, geometrySchema, toParkingRecord } from './parking'
import { publicFixture } from '../test/publicFixture'
import { fact, formatDate } from '../utils/format'
describe('parking facts and geometry', () => {
  it('keeps missing restrictions unknown and does not infer internal metadata', () => {
    const value = toParkingRecord(publicSpotSchema.parse(publicFixture))
    expect(value.maxStay).toBeNull()
    expect(value.disc).toBeNull()
    expect(value.externalId).toBeNull()
    expect(value.lastUpdated).toBeNull()
    expect(value.qualityFlags).toBeNull()
    expect(value.lastVerified).toBe(publicFixture.lastVerifiedAt)
  })
  it('preserves line and polygon geometry without collapsing to points', () => {
    const line = {
      type: 'LineString',
      coordinates: [
        [24.9, 60.1],
        [25, 60.2],
      ],
    }
    const polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [24.9, 60.1],
          [25, 60.1],
          [25, 60.2],
          [24.9, 60.1],
        ],
      ],
    }
    expect(geometrySchema.parse(line)).toEqual(line)
    expect(geometrySchema.parse(polygon)).toEqual(polygon)
    expect(geometrySchema.safeParse({ type: 'Point', coordinates: [600, 24] }).success).toBe(false)
  })
  it('uses explicit missing-data labels and Helsinki time', () => {
    expect(fact(null)).toBe('Not provided')
    expect(fact(0)).toBe('0')
    expect(formatDate(null)).toBe('Not available')
    expect(formatDate('invalid')).toBe('Not available')
    expect(formatDate('2026-01-15T10:00:00Z')).toContain('12:00')
  })
})
