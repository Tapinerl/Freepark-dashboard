import type { AdminApi } from './admin'
import { boundedMap } from '../utils/async'

export const classificationDefinitions = [
  {
    key: 'free_candidate' as const,
    label: 'Potentially free',
    description:
      'The importer found a free-parking claim. A human still needs to check signs, access and restrictions.',
  },
  {
    key: 'conditional_candidate' as const,
    label: 'Restrictions apply',
    description: 'A fee, time, disc, permit or other condition needs careful inspection.',
  },
  {
    key: 'needs_review' as const,
    label: 'Needs investigation',
    description:
      'Important information is missing or conflicting. Free public access cannot be assumed.',
  },
  {
    key: 'excluded' as const,
    label: 'Not eligible',
    description:
      'The imported evidence conflicts with the free-public-parking criteria. This is a classification, not a human rejection.',
  },
]
export const sourceKindUnits = [
  {
    kind: 'osm_dedicated' as const,
    label: 'OSM facilities',
    unit: 'parking facility representations',
  },
  {
    kind: 'osm_roadside' as const,
    label: 'OSM roadside sides',
    unit: 'logical sides of road ways',
  },
  { kind: 'city' as const, label: 'Helsinki City', unit: 'parking-place features' },
]
export async function getClassificationReport(api: AdminApi, signal?: AbortSignal) {
  const requests = sourceKindUnits.flatMap((group) =>
    classificationDefinitions.map((status) => ({ kind: group.kind, eligibility: status.key })),
  )
  const results = await boundedMap(requests, (filter) =>
    api.candidates({ ...filter, limit: 1, offset: 0 }, signal),
  )
  return sourceKindUnits.map((group, index) => ({
    ...group,
    counts: Object.fromEntries(
      classificationDefinitions.map((status, i) => [
        status.key,
        results[index * 4 + i].pagination.total,
      ]),
    ) as Record<(typeof classificationDefinitions)[number]['key'], number>,
  }))
}
