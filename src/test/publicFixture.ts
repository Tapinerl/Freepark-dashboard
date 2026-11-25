// Backend public-contract shape, used only in automated tests.
export const publicFixture = {
  id: 'bfe5bffe-0a74-4635-aee2-5086da7b9c19',
  kind: 'parking_spot',
  parkingType: 'surface',
  feeStatus: 'free',
  accessStatus: 'public',
  eligibilityStatus: 'eligible',
  publicationStatus: 'published',
  verificationStatus: 'verified',
  lastVerifiedAt: '2026-11-24T10:00:00.000Z',
  geometry: { type: 'Point', coordinates: [25, 60] },
  restrictions: {
    maxStayMinutes: null,
    parkingDiscRequired: null,
    openingHours: null,
    availability: 'unknown',
    conditionalRules: [],
    originalExpressions: {},
    durations: [],
    schedules: [],
    legacyConditions: [],
    vehicleRestrictions: {},
  },
  sources: [
    {
      name: 'OpenStreetMap',
      attribution: 'OSM contributors',
      licenseName: 'ODbL',
      licenseUrl: null,
      sourceUrl: null,
    },
  ],
}
export const emptyPublicResponse = {
  scope: 'published',
  data: [],
  pagination: { limit: 10, offset: 0, total: 0 },
}
