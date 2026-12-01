# FreePark Dashboard Documentation

Implementation details, API reference, review workflows, testing, and limitations. See the [README](README.md) for the dashboard overview and local startup.

## Contents

- [Public frontend configuration](#public-frontend-configuration)
- [Routes and authentication](#routes-and-authentication)
- [Parking inspection and verification](#parking-inspection-and-verification)
- [Administrative map and pagination](#administrative-map-and-pagination)
- [Readable locations and parking restrictions](#readable-locations-and-parking-restrictions)
- [Practical analytics and Overview activity](#practical-analytics-and-overview-activity)
- [Exact API integration](#exact-api-integration)
- [Errors, empty states and data meaning](#errors-empty-states-and-data-meaning)
- [Live and demo separation](#live-and-demo-separation)
- [Validation and browser tests](#validation-and-browser-tests)
- [Manual local end-to-end checklist](#manual-local-end-to-end-checklist)
- [Known limitations and backend contract differences](#known-limitations-and-backend-contract-differences)
- [Main implementation files](#main-implementation-files)

## Public frontend configuration

| Variable                        | Value / purpose                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------ |
| `VITE_SUPABASE_URL`             | Your Supabase project origin, for example `https://PROJECT.supabase.co`                          |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The project's **publishable** browser key; never a secret/service-role key                       |
| `VITE_ADMIN_API_BASE_URL`       | Absolute backend **origin**, default `http://127.0.0.1:3001`; the client appends `/api/admin/v1` |
| `VITE_API_BASE_URL`             | Separate public search origin or `/backend` (default); retained for the Overview's published map |
| `API_PROXY_TARGET`              | Vite-only public-read proxy target, for example `http://127.0.0.1:3001`                          |
| `VITE_MAP_STYLE_URL`            | Existing MapLibre style; defaults to the CARTO Positron style with OSM/CARTO attribution         |

All `VITE_` values are public browser configuration. Use a dedicated development Supabase project with asymmetric JWT signing already configured for the backend. The Fastify backend must trust that same issuer and include the exact browser origin in `ADMIN_CORS_ORIGINS`, normally `http://127.0.0.1:5173,http://localhost:5173`. Supabase identity alone never grants a FreePark membership.

Admin requests go directly to the absolute origin with `Authorization: Bearer <session access token>`, `credentials: 'omit'` and `cache: 'no-store'`. They never use the old `/backend` proxy. That proxy remains restricted to its existing public GET allowlist. There are no new proxy routes or backend policy changes.

`.env` and local environment variants remain ignored. Do not store database passwords, service-role keys, private signing keys or administrator passwords in frontend configuration. Never copy session objects into logs, URLs, tickets or screenshots.

## Routes and authentication

| Route            | Behavior                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `/login`         | Accessible password sign-in, loading and invalid-credentials states; no registration                               |
| `/access-denied` | Authenticated identity without current backend access; membership recheck and sign-out                             |
| `/`              | Protected redirect to `/overview`                                                                                  |
| `/overview`      | Protected inventory KPIs, existing Helsinki map, source-health observations and honest unavailable features        |
| `/parking-spots` | Protected candidate pages, detail drawer, source evidence, matches, review inspection, audit and versioned actions |
| `/data-sources`  | Protected source inventory and paginated historical import drawers                                                 |
| `/analytics`     | Protected geometry-error records and paginated OSM/City comparisons                                                |
| `/moderation`    | Protected existing community empty state; community submissions remain a future feature                            |
| `/settings`      | Protected actual account/role/connection status, local preferences and verification policy                         |

Supabase restores and refreshes sessions through its browser SDK. Every initial session/account change must pass `GET /me` before protected pages mount. Only the returned `{issuer,subject,role}` establishes authorization. The server subject must match the session user. Email and JWT metadata never grant privileges.

Membership is rechecked on token refresh, browser focus and every 60 seconds. Any observed 401/403 removes protected views and clears their caches immediately. External revocation can only be detected when the browser next contacts the backend; the backend reauthorizes every request. The Access Denied page can recheck membership after an operator fixes it.

The sidebar performs real Supabase sign-out for the current device (`scope: 'local'`). Protected requests/caches are canceled and cleared immediately, before waiting for the remote revocation request. A failed remote logout remains an explicit warning on the login screen with a retry action. Supabase's SDK clears the local session independently of network success. Other signed-in devices are unaffected. Interface density preferences remain in local storage.

Protected query keys include `['admin', issuer, subject, mode, ...]`. Account changes, logout, role changes and authorization loss cancel requests and clear the complete QueryClient cache. Responses from earlier session generations are discarded. No protected query persistence is configured.

| Backend role | Permissions                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| `admin`      | Inspect; create review; attach evidence; correct geometry; decide; approve; publish; unpublish; retire |
| `read_only`  | All supported admin GET inspections; mutation controls hidden, transport refuses writes                |

The frontend permission checks are usability controls. Fastify remains the security boundary.

## Parking inspection and verification

Parking spots defaults to authenticated, source-reported free-parking discovery through `GET /free-parking`. Explicit free evidence is included independently of original eligibility, including customer-only, private, permit-restricted, unknown-access, conditional and ambiguous records. City imports are outside this discovery endpoint's current scope. Missing fee evidence is not inferred to be free.

Three summary cards use `GET /free-parking/summary` with the same discovery filters and geographic scope: parking facilities, logical roadside sides, and distinct road ways with a matching side. They are separate source units, not a sum of physical locations or available parking spaces. Failures show unavailable counts rather than zeros or demo fallback.

Access, fee, source type and duration filters run on the server. Duration offers known, unknown, explicitly unlimited, and exact baseline limits of 30 minutes, 2 hours, 4 hours and 24 hours. Exact limits send equal `minStayMinutes`/`maxStayMinutes` bounds; conditional-only rules with no reliable baseline do not match them. Known duration can include conditional rules. Unknown duration never means unlimited.

The Verification selector switches from discovery to the existing server review lists: pending review (with needs-evidence, recheck and rejected-history choices), verified, or published. Discovery-only access, fee, duration and source-type controls are disabled and explained in review mode. Review counts and discovery counts are not presented as interchangeable. A linked verified review badge in discovery does not imply publication; the Published list uses the backend publication filter.

The map occupies the wide right column, with dropdown filters stacked in a narrow left column. Small screens stack the filters above the map. Selecting a source opens a centered, scrollable dialog with location, fee evidence, access, maximum stay, disc requirements, conditions and source attribution. IDs, original classification, raw source evidence and matching diagnostics are behind Technical details, loaded only when opened. Ordinary inspection sends no write requests.

**Review parking** opens a reliably linked review, or the existing confirmed review-creation form. Creation requires a meaningful reason and explicit confirmation and creates only a pending review. Roadside records without a current observation can be inspected, but cannot start a side-specific review from this UI. The discovery response includes up to five linked reviews; additional reviews can be browsed with the verification selector. No source or classification is fabricated to make a review link.

**Publish parking** completes verification, approval and publication with one click. Notes are optional, with no minimum length. No evidence type, URL, inspection date or confirmation checkbox is required. New source candidates can be published directly from their detail dialog without manually creating a review. Current saved findings are reused when available; otherwise the click records an explicit `admin_confirmation`, the authenticated administrator identity, current time, confirmed findings and current source conflicts in the append-only audit. No photo/document citation is fabricated. The backend still enforces source versions, exact geometry, freshness, approval, role checks and synthetic-source rejection through separate versioned commands. Backend migration `0010_admin_confirmation.sql` must be applied for this workflow and public visibility. Individual evidence/geometry actions and rejection remain available. It never follows automatically from opening or creating a review. The sequence stops on errors without retrying mutations. After an uncertain creation outcome, inspect Under review before attempting creation again. **Reject candidate** records the existing protected rejected decision with a reason and current version; it does not edit original imported evidence or remove a source-reported discovery record.

The individual review tools support:

1. **Add evidence:** structured method/date, real document/photo references, separate fee/access/availability/location findings and statements, cited references, time/disc/vehicle restrictions, server-produced conflict resolutions and justification. Findings start `unknown`/`uncertain`; importer classifications never prefill affirmative permission. Each statement, reference description, resolution and justification needs 30–4000 characters. Reference indexes are selected through numbered checkboxes and sent zero-based. References require credential-free HTTPS URLs or stable URNs; none are generated. The UI offers on-site signage and authoritative documents. `developer_test` remains recognized by the API contract for tests, but cannot verify/publish and is not offered as real evidence.
2. **Correct geometry:** constrained GeoJSON textarea with WGS84 Point/Polygon/MultiPolygon validation, closed-ring and size checks, original/current geometry and proposed preview, reason, justification and confirmation. Amber dashed lines are original roadside centerlines; purple geometries are corrections/previews. No coordinates or parking footprints are invented. The backend enforces supported geometry close to source evidence. The editor is structured GeoJSON entry, not a map drawing/marker editor. Moving/previewing geometry never establishes verification.
3. **Make decision:** explicit `pending_review`, `needs_more_evidence`, `verified`, `rejected` or `recheck_required`, reason and confirmation. The backend checks evidence and current source versions. Verification does not approve or publish.
4. **Approve:** creates/links an unpublished canonical draft, optionally using an existing permitted draft UUID. It does not make parking public.
5. **Publish:** explicit consequence acknowledgement and current `expectedVersion`. Fastify rechecks current evidence, sources, approval, canonical geometry and publication policy.
6. **Unpublish:** hides the canonical spot through the public API without rejecting or changing the original source record.
7. **Retire:** terminal retirement, with explicit consequences and confirmation.

Attaching evidence, correcting geometry or making a non-verified decision can remove publication. Reverification never restores publication automatically. The backend requires documented public, unconditional free parking with exact supported geometry, no disallowed restrictions and current evidence/approval. Road centerlines and synthetic/test provenance cannot publish.

Every mutation uses the version from the last loaded server review. The returned version is authoritative; the frontend never increments it. Success refreshes review/audit, candidate pages, inventory counts, source reports and public map queries. A 409 reloads inspection, closes the pending action and requires selecting/reconsidering it again. Mutations never retry automatically. After an uncertain network failure inspect the current review and audit before issuing another command.

Review rows contain EWKB geometry. A bounded, read-only decoder converts supported 2D WGS84 EWKB to validated GeoJSON for preview; unsupported/malformed EWKB is omitted. Original source snapshots and candidate/source endpoints already supply GeoJSON. EWKB strings are never passed to MapLibre or submitted as geometry corrections.

The audit is append-only and paginated. Recent approval/visibility events are labelled as audit observations, not inferred current permission. Full publication authority remains on the backend.

## Administrative map and pagination

Discovery list and summary reads run sequentially within the dashboard session. An active bounded read finishes before the next begins, because canceling a browser fetch does not cancel its PostgreSQL scan. Canceled results are discarded, queued obsolete viewports are skipped, and account changes invalidate both active results and queued reads. This avoids overlapping expensive scans against the backend's five-second query limit without retrying failed requests or changing backend limits. The backend also disables PostgreSQL JIT compilation locally within read-only discovery transactions; the setting is restored when each transaction ends.

Discovery begins with a Helsinki viewport around 24.65-25.25 longitude and 60.10-60.40 latitude. After the map loads, actual visible bounds determine the query. Panning or zooming issues debounced bbox queries within the existing Helsinki map bounds; each page contains at most 50 source representations. Filter or viewport changes reset pagination. The UI reports how many records are loaded and whether other pages exist. Offset is capped at 10,000; narrow the map or filters to inspect further results. There is no ten-record shortlist or background inventory download.

The **All stored coverage** option removes the geographic filter, allowing inspection of missing-geometry records. Map changes do not reset these unbounded-geography pages. The map renders only the loaded page, using actual points, polygons and lines. Approximate roadside centerlines remain dashed lines and never become invented parking-space markers. Missing geometry is explicit. Map selection opens the same detail panel as list selection, and list selection highlights its map geometry.

Discovery colors describe fee/access evidence: green for public free-reported parking, orange for customer or conditional access/fee claims, grey for private/restricted/unknown access, and red for ambiguous or conflicting fee evidence. Verification remains a separate badge. The existing verification colors remain on the review views. Overview retains its separate safeguarded public-location map.

## Readable locations and parking restrictions

Discovery uses only returned source address and name fields, followed by actual geometry coordinates if no reliable description is available. Coordinates may be a geometry vertex, not a centroid or legal parking boundary. There is no reverse geocoding or borrowing an address from a nearby building. The compact list response supplies the display facts without a detail request for every source.

Maximum stay uses discovery's normalized baseline and duration rules. Finite conditional rules retain their conditions; an absent baseline is not guessed from fee expressions or raw maximum-stay tags. Explicit unlimited and unknown duration are distinct. Unsupported or conflicting rules remain flagged; raw unnormalized duration evidence is available in Technical details. A free introductory period never becomes a maximum permitted stay. Disc requirements, opening hours, roadside availability and relevant conditions remain visible for inspection.

## Practical analytics and Overview activity

Analytics separates imported source rows, OSM facility representations, roadside logical sides, City parking features, human reviews and canonical published locations. It never adds these different units into a parking-space total. Classification counts use twelve bounded `limit=1` queries (three source kinds × four classifications), reading server totals without downloading the inventory. Each stacked bar uses only its own dataset's classified total, with plain-language classification definitions.

Source quality retains explicit units and historical import meaning. Imported source rows are summed only across the loaded source inventory page; a partial page is labelled.

Human progress separates stored review states, currently verified review representations, reviews needing attention and published canonical locations. There is no reliable distinct count of unreviewed sources or globally unique verified parking locations in the current API. **Not reviewed** is unavailable rather than calculated by subtracting unlike units. A global completeness report would require a read-only backend aggregate by source kind, denominator and field; an unreviewed count would require a distinct source-record/review-link aggregate with effective state semantics.

Overview retains its original layout and public map. **Review activity** reads the first three review representations in backend ID order, then their latest audit entry, with at most three concurrent requests. It labels this as a bounded sample rather than a globally latest feed. A true recent-activity feed would require a server endpoint ordered by audit timestamp with pagination and permission checks. Technical geometry/comparison diagnostics remain available in Analytics under a disclosure. Search demand and community analytics remain unavailable.

## Exact API integration

Response schemas in `src/api/adminContract.ts` mirror the inspected backend `src/services/admin/contract.ts`; evidence/command/geography validation mirrors its parking-review policy and service. Imported payloads/classifications/audit snapshots remain JSON objects because upstream keys are not stable permission contracts.

All paths below are relative to the configured origin plus `/api/admin/v1`:

| Method / path                 | Browser integration                                                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /free-parking`           | Bounded source-reported OSM discovery with source, access, fee, duration, exact minute bounds and geographic filters                           |
| `GET /free-parking/summary`   | Separate facility, roadside-side and distinct-way counts for the same filters; pagination ignored                                              |
| `GET /me`                     | Required initial membership and periodic recheck                                                                                               |
| `GET /dashboard`              | Backend inventory counts and capabilities                                                                                                      |
| `GET /candidates`             | `limit`, `offset`, `kind`, `sourceType`, `eligibility`; UI optional `lon/lat/radius`; typed client also supports `sourceId` and bounded `bbox` |
| `GET /candidates/:kind/:id`   | Candidate detail/observations; review kind returns inspection                                                                                  |
| `GET /sources/:id/evidence`   | **Source-record** UUID, optional correct `observationId`                                                                                       |
| `GET /sources/:id/matches`    | Source-record UUID; `limit`, `offset`, bounded `distance`                                                                                      |
| `GET /reviews/:id`            | Current review, effective state, current/inspected sources, conflicts, recent history                                                          |
| `GET /reviews/:id/audit`      | Bounded full-history pages                                                                                                                     |
| `GET /sources`                | **Data-source** inventory pages                                                                                                                |
| `GET /sources/:id/imports`    | Data-source UUID and historical import pages                                                                                                   |
| `GET /geometry-errors`        | Geometry-error source-record pages                                                                                                             |
| `GET /comparisons`            | `limit`, `offset`, bounded `distanceMeters`; page counts, coverage and limitations                                                             |
| `POST /reviews`               | `{sources:[{sourceRecordId,observationId?}],reason}`                                                                                           |
| `POST /reviews/:id/evidence`  | `{expectedVersion,reason,evidence}`                                                                                                            |
| `POST /reviews/:id/geometry`  | `{expectedVersion,reason,geometry,justification}`                                                                                              |
| `POST /reviews/:id/decision`  | `{expectedVersion,reason,state}`                                                                                                               |
| `POST /reviews/:id/approve`   | `{expectedVersion,reason,existingSpotId?}`                                                                                                     |
| `POST /reviews/:id/publish`   | `{expectedVersion,reason}`                                                                                                                     |
| `POST /reviews/:id/unpublish` | `{expectedVersion,reason}`                                                                                                                     |
| `POST /reviews/:id/retire`    | `{expectedVersion,reason}`                                                                                                                     |

List responses use `{data,pagination:{limit,offset,total}}`; comparisons use `pairs,hasMore,nextOffset` instead. Paging is bounded to 1–100 rows and offsets 0–10000. No total beyond those bounds is silently downloaded. Candidate geographic filtering chooses bbox **or** a complete radius query (50–5000 m); the typed client refuses mixed/incomplete/unknown query fields.

The Overview map shows published parking locations by default, with selectable markers and source/type details in the area panel. Publication changes refresh its public query. It calls `GET /api/parking-spots` within 5 km of Helsinki centre, up to 25 records; it is not citywide map coverage. The optional coverage view remains available. Public detail/health helpers remain separately available. Source candidates are never rendered as “Published locations.”

## Errors, empty states and data meaning

| Status          | User-facing behavior                                                                |
| --------------- | ----------------------------------------------------------------------------------- |
| 400             | Invalid request; correct the entered values                                         |
| 401             | Remove protected views/caches, end the local session and require sign-in            |
| 403             | Remove protected views/caches; Access Denied and membership recheck                 |
| 404             | Resource unavailable; no stale record presented as successful inspection            |
| 409             | Reload current review; reconsider the action and version                            |
| 422             | Render the backend's validated safe `INVALID_REVIEW` message as escaped text        |
| 429             | Rate limited; wait before manually trying again                                     |
| 500             | Sanitized unexpected-backend-error message                                          |
| Network/timeout | Connection error for reads; uncertain-result warning for writes, no automatic retry |

Responses are Zod-validated, reads accept cancellation, and admin requests time out after 15 seconds. Errors do not become zero metrics or automatic fixture fallback. Empty candidate/filter pages, missing imports/matches and unavailable reports are explicit.

Source records, OSM facilities, road ways, roadside logical sides, City parking-place features, zone features, canonical spots and published spots retain distinct units. They are never summed into parking spaces. Latest completed imports are historical observations, not guarantees of current external synchronization. Comparison outcome counts describe only their returned page. Search-demand analytics, community submissions and automated moderation display unavailable/future states; no percentages or historical charts are fabricated.

## Live and demo separation

The workspace starts in **live** mode on reload. Settings or the parking empty state can explicitly select **Demo data**. The persistent indicator remains visible. Existing 17 synthetic fixtures retain invented identifiers, no coordinates and no published records. Demo fixtures never call live review endpoints and their mutation controls remain disabled. Live inventory/query keys are separated by mode and no live measurements are relabelled as demo data. Authentication/membership maintenance is independent of the selected data mode and can still recheck access.

Table density is stored as an interface preference, and discovery does not persist source records or review links in browser storage. Demo selection is not persisted. There is no fake login or local permission switch.

## Validation and browser tests

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run format:check
npm run test:e2e
```

The unit/component suite uses mocked endpoints, opaque test tokens and fake identities. It covers the discovery contract, server-side filters and bounded paging, source-only addresses and fallback, unknown versus unlimited and conditional duration, separate summary units, and map/list selection. Existing password/session, role, auth-cache cleanup, exact API, evidence/geometry, version-conflict, publication-policy, public-only and demo-isolation regression tests remain.

Playwright uses installed Microsoft Edge on desktop/mobile profiles and owns its Vite server. It overrides Supabase/admin/public/map configuration with disposable mocked endpoints and a local test map style; it never signs in to your real Supabase project or calls your real backend/database. It checks real MapLibre/worker initialization and geometry clicks, table/map selection, viewport requests and server duration/access filtering without source mutations, analytics explanations, responsive navigation, drawer focus/Escape, session restoration, source imports, real SDK logout and demo isolation. Tests do not create real publication evidence.

If your existing dev server owns port 5173, use a spare test port:

```powershell
$env:PLAYWRIGHT_PORT='5183'
npm run test:e2e
Remove-Item Env:PLAYWRIGHT_PORT
```

Screenshots and traces are ignored under `test-results/` and `playwright-report/`. Browser basemap tests use an intentionally plain mocked style; real CARTO tiles still depend on network/WebGL availability. A basemap failure leaves inspection tables usable.

## Manual local end-to-end checklist

Use your already configured **development** account. Do not use automated test fixtures as real evidence.

- [ ] Start the existing backend and dashboard; verify the exact origin/CORS and public configuration. No tokens should appear in URLs or logs.
- [ ] Visit a protected URL while signed out. Check responsive login, required/email validation, wrong-password feedback and successful sign-in.
- [ ] Confirm `/me` returns your actual role before any protected page mounts. Reload and check session restoration.
- [ ] Sign in with a genuine account without backend membership: Access Denied. With `read_only`, inspect all views and confirm no mutation controls appear.
- [ ] Inspect candidates across source kinds and tabs; page forward/back, change source/state/geographic filters, and check `(kind,id)` selection.
- [ ] Check the default map/list and server pages of up to 50 source representations. Pan/zoom, filter access/fee/source and select exact 2-hour duration; confirm the loaded count and summary units. Inspect customers-only, private, unknown-access and conflicting-fee records without treating them as public permission.
- [ ] Open Review parking, create a pending review with a meaningful reason and confirmation, then resume its linked review. Where justified, explicitly reject with a reason; confirm imported evidence remains unchanged. Discovery can still show the source claim after rejection.
- [ ] On a legitimately eligible development location, use **Review & publish** with genuine evidence and one set of notes. Confirm once, publish, and inspect the separate evidence/verification/approval/publication audit entries. Reuse saved evidence without repeating notes; confirm missing facts, conflicts and backend failures stop the sequence.
- [ ] Inspect an actual roadside observation: correct source/observation IDs, original tags, attribution, classification, restrictions, centerline and proximity warning.
- [ ] Explicitly create a review for a real candidate that needs review. Confirm it remains pending and unpublished.
- [ ] Attach only evidence you actually inspected, with genuine photo/document references and cited explanations. Resolve current conflicts deliberately; unknown facts must remain unknown.
- [ ] If needed, enter an evidence-backed geometry correction; compare original/current/proposed previews and explicitly confirm. An original centerline must not become an invented parking position.
- [ ] Attempt verification with incomplete/conditional evidence and confirm backend rejection is visible. On a legitimate eligible record, verify, approve and publish as three separate actions.
- [ ] Check current versions and audit after each action. Confirm published visibility through the public API/map, then explicitly unpublish and confirm public disappearance. Retire only a development record intended for terminal retirement.
- [ ] Open the same review in two browser tabs, change it in one, then act from the other. Confirm 409 reload and reconsideration, without automatic repeat publication.
- [ ] Interrupt the network during an action. Inspect current review/audit after reconnecting before issuing any new action.
- [ ] Inspect real source units, geometry errors, comparison limits and historical imports. Confirm unsupported analytics remain unavailable.
- [ ] Switch to Demo data and confirm its badge, lack of real coordinates and disabled mutations. Return to live mode.
- [ ] Log out while a drawer is open. Confirm protected data disappears, Back cannot expose it, preferences remain, and another account receives no earlier account's cached data.
- [ ] Have a backend operator disable/downgrade the development membership, then recheck/focus/refresh. Confirm cache removal or read-only behavior. Backend administration remains outside this repository.

Real password sign-in, live JWKS/CORS/membership validation and genuine parking verification still require this manual development-environment check; passing mocks does not prove those external services are configured or evidence is true.

## Known limitations and backend contract differences

No incompatible endpoint/request fields were introduced relative to the locally inspected Phase 5.3B.1 contract. Its limitations are represented explicitly:

- No text search, arbitrary global sort, multi-state OR filter, source-only exclusion filter or candidate ID search endpoint. The UI exposes supported filters without local-page filtering disguised as server search.
- Source evidence IDs identify source records, while inventory/import IDs identify data sources; these are never interchanged.
- Review geometry is EWKB, not GeoJSON. The preview decoder supports bounded 2D WGS84 Point/LineString/Polygon/MultiPolygon. Unsupported previews are omitted; source GeoJSON inspection remains available.
- Geometry editing uses constrained GeoJSON entry, with no map drawing or fabricated marker coordinates. Backend topology, Helsinki-area and source-proximity checks remain authoritative.
- Single-source review creation is available; combining up to ten distinct records is supported by the typed contract but not the current UI. Matches never automatically link sources.
- No evidence-file uploads, URL fetching or external-document truth verification; references point to existing evidence managed outside this dashboard.
- The review row has no dedicated current approval/publication fields. The UI labels recent audit observations carefully; candidate status and public search provide separate visibility observations. The last 100 embedded actions are supplemented by full paginated audit.
- Published review candidates and the fully safeguarded public published count can differ. Imported coverage is not complete citywide parking coverage.
- Revocation is observed on the next backend request/focus/periodic check. Supabase sign-out does not retroactively invalidate an already-issued JWT under offline verification; disable backend membership for immediate denial of subsequent requests.
- No administrator self-registration, membership editor, automatic approval, community submissions, search event collection, AI moderation, backend changes or deployment.

The existing layout remains the foundation. Larger real inventories/forms may scroll within the existing shell and drawers; no data is hidden to force a fixed-height screenshot.

## Main implementation files

- `src/auth/`: centralized Supabase client, membership/session lifecycle, login, Access Denied and route guard.
- `src/api/admin.ts`, `adminContract.ts`, `reviewValidation.ts`: authenticated typed transport, exact response schemas and validated commands.
- `src/hooks/useAdmin.ts`: identity/mode-scoped query ownership and mutation refresh.
- `src/api/discovery.ts`, `src/utils/discoveryPresentation.ts`: exact discovery contracts, normalized presentation and fee/access map colors.
- `src/utils/parkingPresentation.ts`, `src/hooks/useCandidateRecords.ts`: actual source descriptions, duration/provenance and bounded detail enrichment.
- `src/api/analytics.ts`, `src/pages/Analytics/ParkingAnalytics.tsx`: classification units and human review progress.
- `src/components/parking/`: existing drawer preserved for demo/public inspection; live source/review drawer, evidence form, geometry editor and confirmed actions.
- `src/pages/`: existing Overview/Parking/Settings connected; Data sources and Analytics populated within existing layout components.
- `src/components/maps/ParkingMap.tsx`, `src/utils/ewkb.ts`: preserved GeoJSON layers, roadside/correction distinctions and safe review preview conversion.
- `src/test/`, `src/app/App.test.tsx`, `src/api/*.test.ts`, `e2e/dashboard.spec.ts`: isolated mocked regression coverage.

Supabase session behavior follows the SDK's [session lifecycle](https://supabase.com/docs/guides/auth/sessions) and [auth event documentation](https://supabase.com/docs/reference/javascript/auth-onauthstatechange). Runtime dependencies remain pinned in `package.json` and the lockfile, including `@supabase/supabase-js` 2.119.2.

Raw source identities, geometry metadata, technical classifications, matching diagnostics and audit snapshots are collapsed under **Technical details** in parking drawers. Matching and full audit reads wait until that section opens. Actual geometry previews remain available for inspection. Authentication, roles, version checks and backend verification/approval/publication rules are unchanged.
