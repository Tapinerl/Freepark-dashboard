import { geometrySchema } from '../types/parking'
import type { Geometry } from 'geojson'

// Read-only preview decoder. Never forwards EWKB text to MapLibre or mutation endpoints.
export function ewkbToGeoJSON(hex: string | null): Geometry | null {
  if (!hex || hex.length > 200000 || hex.length % 2 || !/^[0-9a-f]+$/i.test(hex)) return null
  try {
    const bytes = Uint8Array.from(hex.match(/../g)!, (value) => parseInt(value, 16))
    const view = new DataView(bytes.buffer)
    let offset = 0
    function geometry(): unknown {
      const little = view.getUint8(offset++) === 1
      const integer = () => {
        const n = view.getUint32(offset, little)
        offset += 4
        return n
      }
      const type = integer()
      if ((type & 0xc0000000) !== 0) throw new Error('3D preview unsupported')
      if ((type & 0x20000000) !== 0 && integer() !== 4326) throw new Error('Not WGS84')
      const kind = type & 0x0fffffff
      const position = () => {
        const x = view.getFloat64(offset, little),
          y = view.getFloat64(offset + 8, little)
        offset += 16
        return [x, y]
      }
      const list = <T>(read: () => T) => {
        const count = integer()
        if (count > 25000) throw new Error('Preview too large')
        return Array.from({ length: count }, read)
      }
      if (kind === 1) return { type: 'Point', coordinates: position() }
      if (kind === 3) return { type: 'Polygon', coordinates: list(() => list(position)) }
      if (kind === 6)
        return {
          type: 'MultiPolygon',
          coordinates: list(() => {
            const polygon = geometrySchema.parse(geometry())
            if (polygon.type !== 'Polygon') throw new Error('Invalid polygon')
            return polygon.coordinates
          }),
        }
      if (kind === 2) return { type: 'LineString', coordinates: list(position) }
      throw new Error('Unsupported preview type')
    }
    const parsed = geometrySchema.safeParse(geometry())
    return parsed.success && offset === bytes.length ? (parsed.data as Geometry) : null
  } catch {
    return null
  }
}
