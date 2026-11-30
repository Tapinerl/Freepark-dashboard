import { describe, expect, it } from 'vitest'
import { correctedGeometrySchema, evidenceSchema } from './reviewValidation'
import { testEvidence, candidate } from '../test/adminFixture'
import { candidateKey, toCandidateRecord } from '../types/parking'
import { ewkbToGeoJSON } from '../utils/ewkb'
describe('verification inputs', () => {
  it('requires meaningful findings and real cited reference formats', () => {
    expect(evidenceSchema.safeParse(testEvidence).success).toBe(true)
    expect(
      evidenceSchema.safeParse({ ...testEvidence, fee: { ...testEvidence.fee, statement: 'free' } })
        .success,
    ).toBe(false)
    expect(
      evidenceSchema.safeParse({ ...testEvidence, fee: { ...testEvidence.fee, references: [1] } })
        .success,
    ).toBe(false)
    expect(
      evidenceSchema.safeParse({
        ...testEvidence,
        references: [{ ...testEvidence.references[0], reference: 'http://unsafe.invalid' }],
      }).success,
    ).toBe(false)
    expect(
      evidenceSchema.safeParse({
        ...testEvidence,
        references: [
          { ...testEvidence.references[0], reference: 'https://user:password@example.invalid' },
        ],
      }).success,
    ).toBe(false)
    expect(evidenceSchema.safeParse({ ...testEvidence, references: [] }).success).toBe(false)
  })
  it('only accepts bounded WGS84 Point / closed Polygon / MultiPolygon corrections', () => {
    expect(
      correctedGeometrySchema.safeParse({ type: 'Point', coordinates: [24.94, 60.17] }).success,
    ).toBe(true)
    expect(
      correctedGeometrySchema.safeParse({ type: 'Point', coordinates: [60, 200] }).success,
    ).toBe(false)
    expect(
      correctedGeometrySchema.safeParse({
        type: 'LineString',
        coordinates: [
          [24, 60],
          [25, 61],
        ],
      }).success,
    ).toBe(false)
    expect(
      correctedGeometrySchema.safeParse({
        type: 'Polygon',
        coordinates: [
          [
            [24, 60],
            [24.1, 60],
            [24.1, 60.1],
            [24, 60.1],
          ],
        ],
      }).success,
    ).toBe(false)
    expect(
      correctedGeometrySchema.safeParse({
        type: 'Polygon',
        coordinates: [
          [
            [24, 60],
            [24.1, 60],
            [24.1, 60.1],
            [24, 60],
          ],
        ],
      }).success,
    ).toBe(true)
  })
  it('distinguishes same-id candidates by kind and keeps classifications unverified', () => {
    expect(candidateKey(candidate)).not.toBe(candidateKey({ ...candidate, kind: 'review' }))
    expect(toCandidateRecord(candidate).verification).toContain('unverified')
    expect(toCandidateRecord(candidate).geometry).toEqual(candidate.geometry)
  })
  it('decodes EWKB for preview safely and never treats arbitrary text as GeoJSON', () => {
    const buffer = new ArrayBuffer(25)
    const view = new DataView(buffer)
    view.setUint8(0, 1)
    view.setUint32(1, 0x20000001, true)
    view.setUint32(5, 4326, true)
    view.setFloat64(9, 24.94, true)
    view.setFloat64(17, 60.17, true)
    const hex = Array.from(new Uint8Array(buffer), (n) => n.toString(16).padStart(2, '0')).join('')
    expect(ewkbToGeoJSON(hex)).toEqual({ type: 'Point', coordinates: [24.94, 60.17] })
    expect(ewkbToGeoJSON('not geometry')).toBeNull()
    expect(ewkbToGeoJSON('00')).toBeNull()
  })
})
