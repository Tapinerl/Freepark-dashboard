import type { Geometry, Position } from 'geojson'

export type LocationInfo = {
  label: string
  street: string | null
  number: string | null
  district: string | null
  city: string | null
  qualification: string
  approximate: boolean
}
export type DurationInfo = {
  kind: 'limited' | 'unrestricted' | 'unknown'
  minutes: number | null
  label: string
  disc: boolean | null
  conditional: boolean
  conditions: string[]
  provenance: 'source' | 'review' | 'published'
}
export type DurationFilter = 'any' | '30' | '120' | '240' | 'longer' | 'unrestricted' | 'unknown'
export const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const string = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 300) : null
export function geometryPositions(geometry: Geometry | null | undefined): Position[] {
  const positions: Position[] = []
  function walk(value: unknown) {
    if (!Array.isArray(value)) return
    if (
      typeof value[0] === 'number' &&
      typeof value[1] === 'number' &&
      value.every(Number.isFinite)
    )
      positions.push(value as Position)
    else value.forEach(walk)
  }
  if (geometry && 'coordinates' in geometry) walk(geometry.coordinates)
  return positions
}
// A point from the actual geometry is used only for description/sampling, never as a new parking marker.
export function geometryReference(geometry: Geometry | null | undefined): [number, number] | null {
  const points = geometryPositions(geometry)
  return points.length ? [points[0][0], points[0][1]] : null
}
export function locationInfo(
  raw: unknown,
  geometry?: Geometry | null,
  kind?: string,
): LocationInfo {
  const data = object(raw),
    tags = object(data.tags),
    cityProperties = object(object(data.feature).properties)
  const fields = Object.keys(tags).length ? tags : cityProperties
  const street = string(fields['addr:street']),
    number = string(fields['addr:housenumber']),
    district = string(fields['addr:suburb']) || string(fields['addr:district']),
    city = string(fields['addr:city'])
  const full = string(fields['addr:full']),
    name = string(fields.name)
  const point = geometryReference(geometry)
  const address = street ? `${street}${number ? ` ${number}` : ''}` : full
  const area = district || string(fields['addr:place'])
  return {
    street,
    number,
    district,
    city,
    label: address
      ? [address, city].filter(Boolean).join(', ')
      : name
        ? [name, city].filter(Boolean).join(', ')
        : area
          ? `Area: ${[area, city].filter(Boolean).join(', ')}`
          : point
            ? `${point[1].toFixed(5)}, ${point[0].toFixed(5)}`
            : 'Location not provided',
    qualification: address
      ? 'Source-reported address; parking boundaries are not verified.'
      : name
        ? kind === 'osm_roadside'
          ? 'Source-reported road name; a centerline does not locate an exact parking space.'
          : 'Source-reported name; no street address supplied.'
        : area
          ? 'Approximate area only; no street address supplied.'
          : point
            ? 'Source geometry coordinates; no reliable address supplied.'
            : 'The source supplies neither an address nor usable geometry.',
    approximate: !address && !name && !!area,
  }
}
// Matches the inspected backend OSM duration parser: bare numbers have ambiguous units.
export function parseSourceDuration(raw: string): {
  kind: DurationInfo['kind']
  minutes: number | null
} {
  const value = raw.trim().toLowerCase()
  if (['no', 'none', 'unlimited'].includes(value)) return { kind: 'unrestricted', minutes: null }
  const match = /^(\d+(?:\.\d+)?)\s*(minutes?|mins?|m|hours?|h|days?|d|weeks?|w)$/.exec(value)
  const factors: Record<string, number> = {
    minute: 1,
    minutes: 1,
    min: 1,
    mins: 1,
    m: 1,
    hour: 60,
    hours: 60,
    h: 60,
    day: 1440,
    days: 1440,
    d: 1440,
    week: 10080,
    weeks: 10080,
    w: 10080,
  }
  const minutes = match ? Number(match[1]) * factors[match[2]] : NaN
  return Number.isSafeInteger(minutes) && minutes > 0 && minutes <= 2147483647
    ? { kind: 'limited', minutes }
    : { kind: 'unknown', minutes: null }
}
export const formatDuration = (minutes: number) =>
  minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`
export function durationInfo(
  value: unknown,
  raw?: unknown,
  side?: string | null,
  provenance: DurationInfo['provenance'] = 'source',
): DurationInfo {
  const classification = object(value),
    restrictions = object(classification.restrictions)
  const tags = object(object(raw).tags)
  const base: DurationInfo = {
    kind: 'unknown',
    minutes: null,
    label: 'Unknown',
    disc: null,
    conditional: false,
    conditions: [],
    provenance,
  }
  const max = restrictions.maxStayMinutes ?? classification.maxStayMinutes
  const disc = restrictions.parkingDiscRequired ?? classification.parkingDiscRequired
  base.disc = typeof disc === 'boolean' ? disc : null
  const expressions = object(restrictions.originalExpressions)
  base.conditions = [
    ...Object.entries(expressions)
      .filter(([key]) => /conditional|opening_hours|time_interval|times/.test(key))
      .map(([key, v]) => `${key}: ${String(v)}`),
    ...['timeConditions', 'vehicleConditions'].flatMap((key) =>
      Array.isArray(restrictions[key])
        ? (restrictions[key] as unknown[]).filter((v): v is string => typeof v === 'string')
        : [],
    ),
  ]
  for (const key of ['voimassaolo', 'kausi', 'lisatieto', 'pysayttamiskielto'])
    if (string(restrictions[key])) base.conditions.push(`${key}: ${String(restrictions[key])}`)
  base.conditional =
    classification.conditional === true ||
    base.conditions.length > 0 ||
    (Array.isArray(restrictions.conditionalRules) && restrictions.conditionalRules.length > 0) ||
    restrictions.availability === 'scheduled'
  if (typeof max === 'number' && Number.isSafeInteger(max) && max > 0)
    return { ...base, kind: 'limited', minutes: max, label: formatDuration(max) }
  const flags = Array.isArray(classification.qualityFlags) ? classification.qualityFlags : []
  if (
    flags.some(
      (flag) => (typeof flag === 'string' ? flag : object(flag).code) === 'CONFLICTING_MAXSTAY',
    )
  )
    return base
  const durations = Array.isArray(restrictions.durations) ? restrictions.durations.map(object) : []
  const unscoped = durations.filter((rule) => rule.conditional === false && !rule.schedule)
  if (unscoped.length && unscoped.every((rule) => rule.status === 'unlimited') && !base.conditional)
    return { ...base, kind: 'unrestricted', label: 'No known time limit' }
  // Raw fallbacks are limited to an applicable scope; another roadside side is never borrowed.
  const keys = side
    ? [
        `parking:${side}:maxstay`,
        'parking:both:maxstay',
        `parking:condition:${side}:maxstay`,
        'parking:condition:both:maxstay',
        'maxstay',
      ]
    : ['maxstay', 'parking:area:maxstay', 'parking:condition:area:maxstay']
  const rawValue = keys.map((key) => string(tags[key])).find(Boolean)
  const parsed = rawValue
    ? parseSourceDuration(rawValue)
    : { kind: 'unknown' as const, minutes: null }
  if (base.conditional) return base
  if (parsed.kind === 'limited')
    return { ...base, ...parsed, label: formatDuration(parsed.minutes!) }
  if (parsed.kind === 'unrestricted') return { ...base, ...parsed, label: 'No known time limit' }
  return base
}
export function matchesDuration(duration: DurationInfo, filter: DurationFilter) {
  if (filter === 'any') return true
  if (filter === 'unknown') return duration.kind === 'unknown'
  if (filter === 'unrestricted') return duration.kind === 'unrestricted'
  return (
    duration.kind === 'limited' &&
    duration.minutes !== null &&
    (filter === 'longer' ? duration.minutes > 240 : duration.minutes <= Number(filter))
  )
}
export const eligibilityLabels: Record<string, string> = {
  free_candidate: 'Potentially free',
  conditional_candidate: 'Restrictions apply',
  needs_review: 'Needs investigation',
  excluded: 'Not eligible',
  pending_review: 'Under review',
  needs_more_evidence: 'More evidence needed',
  recheck_required: 'Recheck required',
  verified: 'Verified',
  published: 'Published',
  rejected: 'Rejected',
}
export const eligibilityLabel = (value: string) =>
  eligibilityLabels[value] || value.replaceAll('_', ' ')
export function verificationStage(kind: string, eligibility: string, publication?: string | null) {
  if (kind !== 'review')
    return eligibility === 'free_candidate' ? 'Claimed free — unverified' : 'Unverified source'
  if (eligibility === 'rejected') return 'Rejected'
  if (eligibility === 'verified' && publication === 'published') return 'Published'
  if (eligibility === 'verified') return 'Verified'
  return 'Under review'
}
