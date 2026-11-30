# FreePark Dashboard Documentation

Implementation details, API reference, review workflows, testing, and limitations. See the [README](README.md) for the dashboard overview and local startup.

## Contents

- [Public frontend configuration](#public-frontend-configuration)
- [Routes and authentication](#routes-and-authentication)
- [Parking inspection and verification](#parking-inspection-and-verification)
- [Initial working set and administrative map](#initial-working-set-and-administrative-map)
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

Live mode uses real server pages without downloading the entire inventory. Candidate identities and map selection use **`kind:id`**, retaining the source record ID and roadside observation ID separately. Backend order is `kind,id`; text search and arbitrary live sorting are disabled because they are unsupported. Source type, kind, eligibility and a bounded 5 km Helsinki-centre geographic scope use server filters.

The page has three views: **Free parking candidates**, **Under review**, and **Published**. The broad imported-inventory and rejected tabs, disabled text-search/sort controls and duplicate table status columns were removed. The table focuses on location, known duration, status and review actions.

The three summary cards have explicit scopes:

- **Potentially free:** the backend total for the explicit `free_candidate` filter across stored coverage, independent of the shortlist and page filters. This counts source candidates, not verified locations or individual parking spaces.
- **Under review:** the backend's `pendingReviews` count across pending, needs-evidence and recheck reviews.
- **Published:** the backend's safeguarded count of publicly visible canonical locations.

Failed or unavailable reads display an unavailable state, never the full imported inventory or an invented zero. Demo mode does not supply live summary counts.

Free candidates require the explicit `free_candidate` classification and a free fee claim. Known private/restricted access, conditional claims, paid/excluded/unknown imports and rejected reviews are hidden from the default list and map. Missing fee data never establishes free parking. Reliable addresses and duration remain visible; unknown duration remains unknown.

The default view browses all backend-classified free candidates in pages of 25, with the matching total and page count visible. The map displays the current page. **Advanced filters** provides the optional saved shortlist, existing source/geographic filters, and an explicit **Unknown records - investigate** option using `eligibility=needs_review`. Unknown records are labelled separately and do not enter the free-candidate count. Replenishment preserves eligible saved locations and can replace saved locations that no longer qualify; refresh does not silently replace them.

The reviews view defaults to active and verified reviews from a bounded `kind=review` page. Since the API has no OR-state filter, this view hides rejected or unsuitable rows from that page and reports only the number actually shown. Use the review-status selector for exact server filters, including verified or rejected history. Backend pagination remains bounded and can produce a sparse page. Published uses `kind=review&eligibility=published`; the summary card separately uses the fully safeguarded public-location count.

Opening a source candidate only inspects it. The drawer shows attribution/license, original tags and payload, imported classification, fee/access, restrictions, quality flags, geometry, observation provenance and paginated potential matches. Nearby records remain unconfirmed identity suggestions. Source limitations stay visible.

Use **Review & publish** in the table to open the compact publication flow. For the detailed path, an administrator can choose **Start review** in the source drawer, enter a 20–4000 character reason and confirm the source/observation. This creates only a `pending_review`; it does not create a public parking location. **Resume review** opens a review created for that source in this browser. Other existing reviews remain available in **Under review**; the API has no source-to-review lookup. The browser workflow creates a review from one inspected source. The typed API validates the backend's 1–10 source contract, but multi-source selection/linking is not implemented in the UI.

The drawer offers **Review & publish** as the common path. Add one inspected photo/document reference, check the inspection time, and write one set of notes covering fee, public access, restrictions and exact physical location. Confirm the stated findings, then click **Verify, approve & publish**. Notes and the citation are reused for all four findings, the reference description, justification and audit reasons; there is no repeated transcription or confirmation screen for each server step. No findings are submitted until the administrator explicitly confirms them. Importer classifications never substitute for that confirmation.

Existing current evidence can be reused: inspect the saved findings, tick the confirmation and click **Verify, approve & publish**. A new publication note is optional; leaving it blank reuses the saved evidence justification as the audit reason. The sequence creates a review only when necessary, saves new evidence when supplied, verifies when required, approves when required and explicitly publishes through the existing protected endpoints. Every request uses the version returned by the preceding server response. Current approval is observed from versioned audit events; the backend still rechecks it. Already-published reviews are not unnecessarily reverified or unpublished.

Backend policy is unchanged: publication requires documented free, public, unconditional parking with exact supported geometry and current evidence. Road centerlines require a supported geometry correction. Time/disc/vehicle restrictions cannot be published under the current milestone. Current source conflicts require individual cited explanations, not generated boilerplate. If new conflicts appear after creating a review, the pending review is preserved so those explanations can be supplied. Missing facts, failed checks and unsupported geometry are never silently accepted to make the shortcut work.

The sequence displays progress and stops at the first error without retrying mutations. Earlier successful steps remain in the audit. Reload the review, inspect the saved outcome and confirm again before continuing. If review creation has an uncertain network outcome and no returned ID, inspect **Under review** before starting again; the API has no source-to-review lookup. Closing the drawer or changing account/access stops subsequent commands; an already-running command can still complete on the server. A reload preserves server progress but does not automatically resume publication.

**Individual review actions** contains the detailed evidence, geometry, decision and visibility tools below. The review drawer compares original source information with human findings. **Reject candidate** opens the protected rejected-decision form, with a meaningful reason, confirmation and current version. Only successful rejection removes the linked source from this browser's shortlist. Original imports and their evidence remain unchanged. Ordinary shortlist removal never records a rejected decision.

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

## Initial working set and administrative map

The initial selection makes six existing read-only candidate requests, each limited to 20 rows, across fixed geographic cells covering the existing Helsinki map bounds (24.45–25.65 longitude, 59.97–60.60 latitude). Requests use `eligibility=free_candidate` and bounded bboxes; at most three run concurrently. The pool is at most 120 returned rows. Stable `kind:id` ordering followed by farthest-distance selection favors geographical spread. Source-record deduplication avoids selecting multiple roadside sides from the same imported record. Distance uses a real geometry coordinate only for sampling; it never creates a marker. Fewer suitable records produce a smaller shortlist, never synthetic replacements. This is a bounded sample, not an exhaustive inventory or a claim of legal parking.

The API has no shortlist persistence endpoint, so browser storage is scoped to the authenticated issuer and subject. It stores selected source/observation IDs, excluded identities, locally created review links and a bounded paging cursor. Tokens, raw evidence, addresses, geometries and classifications are not stored there. Refresh restores the same identities and fetches current server evidence; changed or unsuitable classifications are hidden from the default view with a warning, and unavailable records are omitted. Refresh does not silently replace records or restore publication. Preferences are local to this browser, do not synchronize between devices, and unrelated accounts use separate keys. Storage errors are visible. Exclusions and review links are each capped at 1,000; reaching a cap preserves existing exclusions and shows a warning rather than silently dropping them.

**Remove from shortlist** changes only this working set. **Replenish shortlist** explicitly preserves remaining identities and searches for replacements excluding removed identities. It reads the first six pages again and, when needed, one additional page per cell using the saved cursor: at most 240 returned rows per replenishment, never the entire database. Each page has 20 rows; offsets stay within the backend's 10,000 limit. The bounded pool can yield fewer than ten even if suitable records exist elsewhere or deeper in the inventory. The default view browses the full free-candidate inventory with pagination; the saved shortlist is optional under **Advanced filters**. No backend extension was needed for these bounded reads.

Points, LineStrings, polygons and MultiPolygons use efficient GeoJSON layers. Original roadside centerlines remain dashed amber lines; they are not converted into parking-space points. Other geometries use amber for unverified claims, blue for under review, teal for verified, green for published and red for rejected. Corrected previews remain purple. Table selection highlights and zooms to the actual geometry; map selection opens the same detail drawer and a readable selected-location card. Missing geometry is explicit. Duration filtering changes both the loaded table and map. Panning does not fetch additional candidates. The Overview map remains a separate, safeguarded public-location map.

## Readable locations and parking restrictions

Source detail is loaded only for the current page or shortlist. Location descriptions use actual `addr:street`, `addr:housenumber`, city/suburb fields and source/road names. A district without a street is labelled an approximate area. City payloads are inspected at `feature.properties`; the current City schema does not reliably provide a street address. If no reliable description exists, actual geometry coordinates are shown. The coordinate reference can be a geometry vertex, not a centroid or legal boundary. No reverse geocoder or additional external request is used. IDs remain in secondary drawer details; source attribution, payloads and original OSM object links remain inspectable.

Duration uses backend-normalized restrictions and source duration evidence, including City normalization and side-specific OSM tags. Explicit unit values display minutes/hours; ambiguous bare numbers, missing or conflicting restrictions remain **Unknown**. Only an explicit unrestricted source statement produces **No known time limit**, with its source qualification. Disc requirements and conditional hours/vehicle restrictions appear separately. Source claims and human findings have distinct provenance, and geometry/evidence corrections do not overwrite source imports. Duration is visible in the table, drawer and selected map card.

The duration filter offers any, up to 30 minutes, up to 2 hours, up to 4 hours, over 4 hours, explicitly unrestricted and unknown. It clearly filters **loaded results only** because the API has no server duration filter. Numeric buckets never include unknown or unrestricted records. Text search is likewise limited to the ten-candidate working set or demo fixtures; general live candidate search and arbitrary sorting remain disabled.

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

The retained public map calls `GET /api/parking-spots` within 5 km of Helsinki centre, up to 25 records; it is not citywide map coverage. Public detail/health helpers remain separately available. Source candidates are never rendered as “Published locations.”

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

Table density is stored as an interface preference, and the live shortlist stores only identity-scoped working-set metadata as described above. Demo selection is not persisted. There is no fake login or local permission switch.

## Validation and browser tests

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run format:check
npm run test:e2e
```

The unit/component suite uses mocked endpoints, opaque test tokens and fake identities. It covers deterministic eligible sampling, persistence/account isolation, removal/replenishment, source-only addresses and fallback, unknown versus unrestricted duration, duration filters, classification units, scoped summary counts, explicit unknown-record browsing, map/list selection, review creation/resumption and formal rejection. Existing password/session, role, auth-cache cleanup, exact API, evidence/geometry, version-conflict, publication-policy, public-only and demo-isolation regression tests remain.

Playwright uses installed Microsoft Edge on desktop/mobile profiles and owns its Vite server. It overrides Supabase/admin/public/map configuration with disposable mocked endpoints and a local test map style; it never signs in to your real Supabase project or calls your real backend/database. It checks real MapLibre/worker initialization and geometry clicks, table/map selection, ten saved candidates across refresh, removal/replenishment without source mutations, duration filtering, analytics explanations, responsive navigation, drawer focus/Escape, session restoration, source imports, real SDK logout and demo isolation. Tests do not create real publication evidence.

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
- [ ] Check that the default map/table shows a server page of up to 25 claimed-free candidates. Select the optional saved shortlist under Advanced filters and check its limit of ten. Inspect a source address or coordinate fallback, duration/unknown/unrestricted qualification, disc requirement and any conditions.
- [ ] Remove one candidate, refresh, and confirm it stays excluded without source changes. Explicitly replenish and confirm remaining identities stay stable. Check a second account does not inherit this working set.
- [ ] Start a review with a meaningful reason, then resume it from the shortlist. Compare original source and human findings. Where justified, explicitly reject with a reason; confirm the source leaves the shortlist while imported evidence remains inspectable.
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
- `src/api/shortlist.ts`, `src/hooks/useShortlist.ts`: bounded deterministic selection and identity-scoped working-set persistence.
- `src/utils/parkingPresentation.ts`, `src/hooks/useCandidateRecords.ts`: actual source descriptions, duration/provenance and bounded detail enrichment.
- `src/api/analytics.ts`, `src/pages/Analytics/ParkingAnalytics.tsx`: classification units and human review progress.
- `src/components/parking/`: existing drawer preserved for demo/public inspection; live source/review drawer, evidence form, geometry editor and confirmed actions.
- `src/pages/`: existing Overview/Parking/Settings connected; Data sources and Analytics populated within existing layout components.
- `src/components/maps/ParkingMap.tsx`, `src/utils/ewkb.ts`: preserved GeoJSON layers, roadside/correction distinctions and safe review preview conversion.
- `src/test/`, `src/app/App.test.tsx`, `src/api/*.test.ts`, `e2e/dashboard.spec.ts`: isolated mocked regression coverage.

Supabase session behavior follows the SDK's [session lifecycle](https://supabase.com/docs/guides/auth/sessions) and [auth event documentation](https://supabase.com/docs/reference/javascript/auth-onauthstatechange). Runtime dependencies remain pinned in `package.json` and the lockfile, including `@supabase/supabase-js` 2.119.2.

Raw source identities, geometry metadata, technical classifications, matching diagnostics and audit snapshots are collapsed under **Technical details** in parking drawers. Matching and full audit reads wait until that section opens. Actual geometry previews remain available for inspection. Authentication, roles, version checks and backend verification/approval/publication rules are unchanged.
