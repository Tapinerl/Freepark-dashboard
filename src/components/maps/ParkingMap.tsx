import { useEffect, useMemo, useRef, useState } from 'react'
import type { FeatureCollection, Position } from 'geojson'
import type { Map as LibreMap, ExpressionSpecification } from 'maplibre-gl'
import { MapPin } from 'lucide-react'
import type { ParkingRecord } from '../../types/parking'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'

const NO_RECORDS: ParkingRecord[] = []
export default function ParkingMap({
  records = NO_RECORDS,
  selectedId,
  onSelect,
  message,
}: {
  records?: ParkingRecord[]
  selectedId?: string
  onSelect?: (id: string) => void
  message?: string
}) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<LibreMap | null>(null)
  const select = useRef(onSelect)
  const [failure, setFailure] = useState(false)
  const [ready, setReady] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    select.current = onSelect
  }, [onSelect])
  const geojson = useMemo<FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: records
        .filter((r) => r.geometry)
        .map((r) => ({
          type: 'Feature',
          id: r.id,
          geometry: r.geometry!,
          properties: { id: r.id, source: r.source, side: r.side },
        })),
    }),
    [records],
  )
  useEffect(() => {
    let disposed = false
    let instance: LibreMap | undefined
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
            minZoom: 8,
            maxZoom: 19,
            maxBounds: [
              [24.45, 59.97],
              [25.65, 60.6],
            ],
            attributionControl: { compact: true },
          })
          map.current = instance
          instance.addControl(new NavigationControl({ showCompass: false }), 'top-left')
          instance.on('error', () => setFailure(true))
          instance.on('load', () => setFailure(false))
          instance.once('idle', () => setReady(true))
        } catch {
          setFailure(true)
        }
      })
      .catch(() => setFailure(true))
    return () => {
      disposed = true
      instance?.remove()
      map.current = null
    }
  }, [attempt])
  useEffect(() => {
    // Dynamic import may finish after this effect. Wait for the container's map.
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    let attachedMap: LibreMap | null = null
    const update = () => {
      const instance = map.current
      if (!instance || cancelled) return
      if (!instance.getSource('parking')) {
        instance.addSource('parking', { type: 'geojson', data: geojson })
        const color: ExpressionSpecification = [
          'match',
          ['get', 'source'],
          'City of Helsinki',
          '#278279',
          '#0055b8',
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
          paint: { 'line-color': [...color], 'line-width': 3 },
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
          paint: { 'line-color': '#141414', 'line-width': 5 },
        })
        instance.addLayer({
          id: 'selected-point',
          type: 'circle',
          source: 'parking',
          filter: ['all', ['==', '$type', 'Point'], ['==', 'id', '']],
          paint: {
            'circle-radius': 10,
            'circle-color': '#0055b8',
            'circle-stroke-width': 3,
            'circle-stroke-color': '#141414',
          },
        })
        instance.on('click', (event) => {
          const feature = instance.queryRenderedFeatures(event.point, {
            layers: ['parking-point', 'parking-line', 'parking-fill'],
          })[0]
          if (feature?.properties?.id) select.current?.(String(feature.properties.id))
        })
      }
      const source = instance.getSource('parking') as import('maplibre-gl').GeoJSONSource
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
      if (chosen?.geometry && 'coordinates' in chosen.geometry) {
        const points: Position[] = []
        const walk = (coordinates: unknown) => {
          if (!Array.isArray(coordinates)) return
          if (typeof coordinates[0] === 'number') points.push(coordinates as Position)
          else coordinates.forEach(walk)
        }
        walk(chosen.geometry.coordinates)
        if (points.length)
          instance.fitBounds(
            [
              [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
              [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
            ],
            { padding: 60, maxZoom: 16, duration: 0 },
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
      if (attachedMap.isStyleLoaded()) update()
      else attachedMap.once('load', update)
    }
    attach()
    return () => {
      cancelled = true
      clearTimeout(timer)
      attachedMap?.off('load', update)
    }
  }, [geojson, selectedId, attempt])
  return (
    <div className="map-frame" data-map-ready={ready}>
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
              setReady(false)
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
    </div>
  )
}
