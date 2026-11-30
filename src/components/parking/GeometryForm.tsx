import { useMemo, useState } from 'react'
import { correctedGeometrySchema } from '../../api/reviewValidation'
import { geometrySchema } from '../../types/parking'
import type { ParkingRecord } from '../../types/parking'
import type { ReviewDetail } from '../../api/admin'
import type { z } from 'zod'
import MapView from '../maps/MapView'
import { ewkbToGeoJSON } from '../../utils/ewkb'
import { locationInfo } from '../../utils/parkingPresentation'
export type CorrectedGeometry = z.infer<typeof correctedGeometrySchema>
// eslint-disable-next-line react-refresh/only-export-components
export function reviewMapRecords(detail: ReviewDetail): ParkingRecord[] {
  const template: ParkingRecord = {
    id: '',
    name: '',
    source: 'Original source',
    externalId: null,
    category: 'source',
    fee: null,
    access: null,
    eligibility: 'unverified',
    verification: 'Preview only',
    tab: 'Under review',
    lastUpdated: null,
    lastVerified: null,
    geometry: null,
    side: null,
    maxStay: null,
    disc: null,
    conditions: null,
    qualityFlags: null,
    attribution: null,
    synthetic: false,
  }
  const sources = detail.currentSources.flatMap((source) => {
    const geometry = geometrySchema.safeParse(source.snapshot.geometry)
    return geometry.success
      ? [
          {
            ...template,
            id: source.sourceRecordId,
            name: locationInfo(source.snapshot.rawData, geometry.data).label,
            geometry: geometry.data,
            side: typeof source.snapshot.side === 'string' ? source.snapshot.side : null,
          },
        ]
      : []
  })
  const corrected = ewkbToGeoJSON(detail.review.geometry)
  const sourceSide = detail.currentSources[0]?.snapshot.side
  return [
    ...sources,
    ...(corrected
      ? [
          {
            ...template,
            id: 'current-review',
            name: 'Current review geometry',
            source:
              detail.review.geometryOrigin === 'reviewer_correction'
                ? 'Corrected preview'
                : 'Review source geometry',
            side:
              detail.review.geometryOrigin === 'source' && typeof sourceSide === 'string'
                ? sourceSide
                : null,
            geometry: corrected,
          },
        ]
      : []),
  ]
}
export default function GeometryForm({
  detail,
  onChange,
}: {
  detail: ReviewDetail
  onChange: (geometry: CorrectedGeometry | null) => void
}) {
  const [text, setText] = useState('')
  const parsed = useMemo(() => {
    try {
      return correctedGeometrySchema.safeParse(JSON.parse(text))
    } catch {
      return null
    }
  }, [text])
  const originals = reviewMapRecords(detail)
  const preview =
    parsed?.success && originals.length
      ? {
          ...originals[0],
          id: 'proposed-correction',
          name: 'Proposed correction',
          source: 'Corrected preview',
          side: null,
          geometry: parsed.data,
        }
      : null
  return (
    <>
      <p>
        Enter an evidence-supported GeoJSON geometry in WGS84 longitude,latitude. Accepted: Point,
        Polygon, MultiPolygon. Polygon rings must close. No coordinates are generated.
      </p>
      <label>
        Corrected geometry (GeoJSON)
        <textarea
          className="geometry-editor"
          value={text}
          maxLength={100000}
          required
          onChange={(event) => {
            setText(event.target.value)
            try {
              const result = correctedGeometrySchema.safeParse(JSON.parse(event.target.value))
              onChange(result.success ? result.data : null)
            } catch {
              onChange(null)
            }
          }}
        />
      </label>
      {text && !parsed?.success && (
        <p role="alert">
          Enter valid WGS84 Point, Polygon or MultiPolygon GeoJSON with closed rings.
        </p>
      )}
      <MapView
        records={preview ? [...originals, preview] : originals}
        message="Original source and corrected preview · no verification implied"
      />
      <p className="muted">
        Amber dashed lines show roadside source centerlines. Purple lines show review/correction
        geometry. The backend validates support and proximity to the source; a preview does not
        verify a location.
      </p>
    </>
  )
}
