import type { DiscoveryItem } from '../api/discovery'
import type { ParkingRecord } from '../types/parking'
import { formatDuration, locationInfo } from './parkingPresentation'

export type MapBounds = [number, number, number, number]
export const HELSINKI_BOUNDS: MapBounds = [24.65, 60.1, 25.25, 60.4]
export const accessLabels: Record<DiscoveryItem['access'], string> = {
  public: 'Public access',
  customers: 'Customers only',
  private: 'Private',
  permit_only: 'Permit required',
  restricted_other: 'Restricted access',
  unknown: 'Access unknown',
  permissive: 'Permissive access',
}
export const feeLabels: Record<DiscoveryItem['feeCategory'], string> = {
  unconditional: 'Free reported',
  conditional: 'Conditionally free',
  ambiguous: 'Conflicting or unclear fee evidence',
}
export function discoveryColor(item: DiscoveryItem) {
  if (item.feeCategory === 'ambiguous') return '#a63a39'
  if (['private', 'permit_only', 'restricted_other', 'unknown'].includes(item.access))
    return '#717b85'
  if (item.feeCategory === 'conditional' || item.access !== 'public') return '#b66b00'
  return '#25794a'
}
export function toDiscoveryRecord(item: DiscoveryItem): ParkingRecord {
  const location = locationInfo(
    {
      tags: {
        name: item.name,
        'addr:street': item.address.street,
        'addr:housenumber': item.address.houseNumber,
        'addr:city': item.address.city,
        'addr:full': item.address.full,
      },
    },
    item.geometry,
    item.sourceType,
  )
  const rules = item.durationRules.filter(
    (rule) => rule.status === 'parsed' && rule.minutes !== null,
  )
  const finite = [...new Set(rules.map((rule) => rule.minutes!))]
  const conditional = rules.some((rule) => rule.conditional)
  const label =
    item.durationStatus === 'unknown'
      ? 'Unknown'
      : item.durationStatus === 'unlimited'
        ? 'Explicitly unlimited'
        : item.maxStayMinutes !== null
          ? formatDuration(item.maxStayMinutes)
          : finite.length
            ? `${finite.map(formatDuration).join(' / ')} (${conditional ? 'conditional' : 'rules apply'})`
            : 'Known rules; inspect conditions'
  return {
    discovery: item,
    id: item.id,
    name: location.label,
    location,
    duration: {
      kind:
        item.durationStatus === 'known'
          ? 'limited'
          : item.durationStatus === 'unlimited'
            ? 'unrestricted'
            : 'unknown',
      minutes: item.maxStayMinutes,
      label,
      disc: item.parkingDiscRequired,
      conditional,
      conditions: item.durationRules.map(
        (rule) => `${rule.raw}${rule.schedule ? ` · ${rule.schedule.raw}` : ''}`,
      ),
      provenance: 'source',
    },
    source: item.attribution.name,
    externalId: item.externalId,
    category: item.sourceType === 'osm_roadside' ? 'Roadside side' : 'Parking facility',
    fee: item.sourceReportedFeeStatus,
    access: item.access,
    eligibility: item.originalClassification?.eligibility || 'unknown',
    verification: item.reviews.some((review) => review.effectiveState === 'verified')
      ? 'Verified review linked'
      : item.reviews.length
        ? 'Review linked'
        : 'Source-reported',
    tab: 'Candidates',
    lastUpdated: null,
    lastVerified: null,
    geometry: item.geometry,
    side: item.side,
    maxStay: item.maxStayMinutes,
    disc: item.parkingDiscRequired,
    conditions: null,
    qualityFlags: item.qualityFlags,
    attribution: item.attribution.attribution,
    synthetic: false,
  }
}
