import { useEffect, useMemo, useRef, useState } from 'react'
import type { FeatureCollection } from 'geojson'
import type { Map as LibreMap, ExpressionSpecification } from 'maplibre-gl'
import { MapPin } from 'lucide-react'
import type { ParkingRecord } from '../../types/parking'
import { geometryPositions } from '../../utils/parkingPresentation'
import { discoveryColor } from '../../utils/discoveryPresentation'
import type { MapBounds } from '../../utils/discoveryPresentation'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'

const NO_RECORDS: ParkingRecord[] = []
export default function ParkingMap({
  records = NO_RECORDS,
  selectedId,
  onSelect,
  message,
  initialBounds,
  onBoundsChange,
}: {
  records?: ParkingRecord[]
  selectedId?: string
  onSelect?: (id: string) => void
  message?: string
  initialBounds?: MapBounds
  onBoundsChange?: (bounds: MapBounds) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<LibreMap | null>(null)
  const select = useRef(onSelect)
  const viewport = useRef(onBoundsChange)
  const startingBounds = useRef(initialBounds)
  const [failure, setFailure] = useState(false)
  const [rendered, setRendered] = useState<{
    data: FeatureCollection
    selectedId?: string
    attempt: number
  } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [dismissedPreview, setDismissedPreview] = useState<string>()
  useEffect(() => {
    select.current = onSelect
    viewport.current = onBoundsChange
  }, [onSelect, onBoundsChange])
  const geojson = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: records
        .filter((r) => r.geometry)
        .map((r) => ({
          type: 'Feature',
          id: r.id,
          geometry: r.geometry!,
          properties: {
            id: r.id,
            source: r.source,
            side: r.side,
            roadside: r.candidate?.kind === 'osm_roadside' || r.side !== null,
            preview: r.source === 'Corrected preview',
            discoveryColor: r.discovery ? discoveryColor(r.discovery) : null,
            stage:
              r.tab === 'Published'
                ? 'published'
                : r.verification === 'Rejected' || r.eligibility === 'rejected'
                  ? 'rejected'
                  : r.verification === 'Verified'
                    ? 'verified'
                    : r.candidate?.kind === 'review' || r.reviewId
                      ? 'under_review'
                      : 'unverified',
          },
        })),
    }),
    [records],
  )
  const ready =
    rendered?.data === geojson && rendered.selectedId === selectedId && rendered.attempt === attempt
  useEffect(() => {
    let disposed = false
    let instance: LibreMap | undefined
    let resize: ResizeObserver | undefined
    import('maplibre-gl')
      .then(({ Map, NavigationControl, setWorkerUrl }) => {
        if (disposed || !container.current) return
        try {
          setWorkerUrl(workerUrl)
          instance = new Map({
            container: container.current,
            style:
              import.meta.env.VITE_MAP_STYLE_URL ||
              'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
            center: [24.96, 60.19],
            zoom: 10.6,
            ...(startingBounds.current
              ? {
                  bounds: [
                    [startingBounds.current[0], startingBounds.current[1]],
                    [startingBounds.current[2], startingBounds.current[3]],
                  ] as [[number, number], [number, number]],
                  fitBoundsOptions: { padding: 25 },
                }
              : {}),
            minZoom: 8,
            maxZoom: 19,
            maxBounds: [
              [24.45, 59.97],
              [25.65, 60.6],
            ],
            attributionControl: { compact: true },
          })
          map.current = instance
          resize = new ResizeObserver(() => instance?.resize())
          resize.observe(container.current)
          instance.addControl(new NavigationControl({ showCompass: false }), 'top-left')
          instance.on('error', () => setFailure(true))
          instance.on('load', () => setFailure(false))
          let boundsTimer: ReturnType<typeof setTimeout>
          const reportBounds = () => {
            clearTimeout(boundsTimer)
            boundsTimer = setTimeout(() => {
              if (!instance || disposed || !viewport.current) return
              const bounds = instance.getBounds()
              // Clamp to the supported Helsinki coverage; this also keeps queries under one square degree.
              const clipped: MapBounds = [
                Math.max(24.45, bounds.getWest()),
                Math.max(59.97, bounds.getSouth()),
                Math.min(25.65, bounds.getEast()),
                Math.min(60.6, bounds.getNorth()),
              ]
              if (clipped[0] < clipped[2] && clipped[1] < clipped[3])
                viewport.current(clipped.map((value) => Number(value.toFixed(5))) as MapBounds)
            }, 350)
          }
          instance.on('load', reportBounds)
          instance.on('moveend', reportBounds)
          instance.on('remove', () => clearTimeout(boundsTimer))
        } catch {
          setFailure(true)
        }
      })
      .catch(() => setFailure(true))
    return () => {
      disposed = true
      resize?.disconnect()
      instance?.remove()
      map.current = null
    }
  }, [attempt])
  useEffect(() => {
    // Dynamic import may finish after this effect. Wait for the container's map.
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    let attachedMap: LibreMap | null = null
    const markReady = () => {
      if (!cancelled) setRendered({ data: geojson, selectedId, attempt })
    }
    const update = () => {
      const instance = map.current
      if (!instance || cancelled) return
      if (!instance.getSource('parking')) {
        instance.addSource('parking', { type: 'geojson', data: geojson })
        const color: ExpressionSpecification = [
          'case',
          ['boolean', ['get', 'preview'], false],
          '#8b36b3',
          ['!=', ['get', 'discoveryColor'], null],
          ['coalesce', ['get', 'discoveryColor'], '#717b85'],
          ['boolean', ['get', 'roadside'], false],
          '#b66b00',
          [
            'match',
            ['get', 'stage'],
            'published',
            '#25794a',
            'verified',
            '#278279',
            'rejected',
            '#a63a39',
            'under_review',
            '#0055b8',
            '#a46a14',
          ],
        ]
        instance.addLayer({
          id: 'parking-fill',
          type: 'fill',
          source: 'parking',
          filter: ['==', '$type', 'Polygon'],
          paint: { 'fill-color': [...color], 'fill-opacity': 0.22 },
        })
        instance.addLayer({
          id: 'parking-line',
          type: 'line',
          source: 'parking',
          filter: ['!=', '$type', 'Point'],
          paint: {
            'line-color': [...color],
            'line-width': 3,
            'line-dasharray': [
              'case',
              ['boolean', ['get', 'roadside'], false],
              ['literal', [2, 2]],
              ['literal', [1, 0]],
            ],
          },
        })
        instance.addLayer({
          id: 'parking-point',
          type: 'circle',
          source: 'parking',
          filter: ['==', '$type', 'Point'],
          paint: {
            'circle-color': [...color],
            'circle-radius': 6,
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 2,
          },
        })
        instance.addLayer({
          id: 'selected-line',
          type: 'line',
          source: 'parking',
          filter: ['==', 'id', ''],
          paint: {
            'line-color': [...color],
            'line-width': 5,
            'line-dasharray': [
              'case',
              ['boolean', ['get', 'roadside'], false],
              ['literal', [2, 2]],
              ['literal', [1, 0]],
            ],
          },
        })
        instance.addLayer({
          id: 'selected-point',
          type: 'circle',
          source: 'parking',
          filter: ['all', ['==', '$type', 'Point'], ['==', 'id', '']],
          paint: {
            'circle-radius': 10,
            'circle-color': [...color],
            'circle-stroke-width': 3,
            'circle-stroke-color': '#141414',
          },
        })
        instance.on('click', (event) => {
          const feature = instance.queryRenderedFeatures(event.point, {
            layers: ['parking-point', 'parking-line', 'parking-fill'],
          })[0]
          if (feature?.properties?.id) {
            setDismissedPreview(undefined)
            select.current?.(String(feature.properties.id))
          }
        })
      }
      const source = instance.getSource('parking') as import('maplibre-gl').GeoJSONSource
      instance.once('idle', markReady)
      source.setData(geojson)
      instance.setFilter('selected-line', [
        'all',
        ['!=', '$type', 'Point'],
        ['==', 'id', selectedId || ''],
      ])
      instance.setFilter('selected-point', [
        'all',
        ['==', '$type', 'Point'],
        ['==', 'id', selectedId || ''],
      ])
      const chosen = geojson.features.find((f) => f.id === selectedId)
      if (!viewport.current) {
        const points = chosen
          ? geometryPositions(chosen.geometry)
          : geojson.features.flatMap((feature) => geometryPositions(feature.geometry))
        if (points.length)
          instance.fitBounds(
            [
              [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
              [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
            ],
            { padding: 60, maxZoom: chosen ? 16 : 12, duration: 0 },
          )
      }
    }
    const attach = () => {
      if (cancelled) return
      if (!map.current) {
        timer = setTimeout(attach, 100)
        return
      }
      attachedMap = map.current
      // An existing GeoJSON source can be processing in its worker even after
      // the initial style load. Waiting for another one-time load event stalls updates.
      if (attachedMap.getSource('parking') || attachedMap.isStyleLoaded()) update()
      else attachedMap.once('load', update)
    }
    attach()
    return () => {
      cancelled = true
      clearTimeout(timer)
      attachedMap?.off('load', update)
      attachedMap?.off('idle', markReady)
    }
  }, [geojson, selectedId, attempt])
  return (
    <div
      className="map-frame"
      data-map-ready={ready}
      data-feature-count={geojson.features.length}
      data-selected-id={selectedId || ''}
    >
      <div
        className="map-canvas"
        ref={container}
        role="region"
        aria-label="Interactive Helsinki parking map"
      />
      {failure && (
        <div className="map-error" role="status">
          Basemap unavailable. Parking details remain available in the list.{' '}
          <button
            className="text-link"
            onClick={() => {
              setFailure(false)
              setRendered(null)
              setAttempt(attempt + 1)
            }}
          >
            Reload map
          </button>
        </div>
      )}
      {message && (
        <div className="map-notice">
          <MapPin size={17} aria-hidden="true" />
          <div>
            <strong>{message}</strong>
            <span>Helsinki · No inferred demand or coverage measurements</span>
          </div>
        </div>
      )}
      {dismissedPreview !== selectedId &&
        records.find((record) => record.id === selectedId) &&
        (() => {
          const record = records.find((row) => row.id === selectedId)!
          return (
            <aside className="map-selection-card" aria-label="Selected parking location">
              <button
                className="text-link map-preview-close"
                aria-label="Close map preview"
                onClick={() => setDismissedPreview(selectedId)}
              >
                Close preview
              </button>
              <strong>{record.name}</strong>
              <span>{record.verification}</span>
              <span>
                {record.duration?.label || 'Duration unknown'}
                {record.duration?.disc ? ' · Parking disc required' : ''}
              </span>
              {record.duration?.conditional && <span>Time or vehicle conditions apply</span>}
              <small>
                {record.location?.qualification || 'Inspect the source evidence before deciding.'}
              </small>
              {onSelect && (
                <button className="text-link" onClick={() => onSelect(record.id)}>
                  View details
                </button>
              )}
            </aside>
          )
        })()}
    </div>
  )
}
