# FreePark Admin · Helsinki

Phase 5.3A: a React administration workspace for inspecting parking data. The Overview follows the supplied Figma screenshot: a fixed 230 px white sidebar, compact metric columns, a large Helsinki map with an adjacent detail panel, and divided insight/activity sections. Candidate inspection and source monitoring are the other primary views.

This phase implements the frontend foundation. It does not add authentication, server mutations, database migrations, community submissions, behavioral tracking or deployment.

## Run locally

Use Node.js 22.13 or later in the Node 22 line, Node 24, or Node 26+. Development was validated with Node 22.23.3 and npm 10.9.9.

From this Git repository:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

In the supplied workspace the Git repository is nested one level below the workspace root:

```powershell
git clone https://github.com/Tapinerl/Freepark-dashboard.git
cd Freepark-dashboard
npm ci
Copy-Item .env.example .env
npm run dev
```

Open **http://127.0.0.1:5173**. Start the existing backend separately on port 3001 for public data; the dashboard starts without it and shows explicit connection/unavailable states. Select **Parking spots → Explore with demo data**, or **Settings → Data preferences → Demo data**, to inspect synthetic candidates without a backend.

## Stack

Runtime dependencies are pinned in `package.json` and `package-lock.json`:

| Package           | Version / purpose                                       |
| ----------------- | ------------------------------------------------------- |
| React / React DOM | 19.3.1                                                  |
| TypeScript        | 6.0.3, compatible with the ESLint toolchain             |
| Vite              | 8.3.8                                                   |
| Tailwind CSS      | 4.3.5, Vite plugin plus shared CSS tokens               |
| React Router DOM  | 7.18.7                                                  |
| TanStack Query    | 5.108.4, cancellation and separate live/demo query keys |
| Lucide React      | 1.80.0                                                  |
| MapLibre GL JS    | 6.19.0, lazy-loaded map and bundled module worker       |
| Zod               | 4.6.7, runtime public-contract validation               |

ESLint, Vitest, Testing Library, jsdom, Playwright and Prettier support development. Recharts is intentionally omitted because no secure chart/reporting data is available; there are no fabricated charts.

MapLibre v6 uses an explicit Vite-bundled worker URL following the [official installation guidance](https://maplibre.org/maplibre-gl-js/docs/). This is needed for both development and production builds.

## Routes and behavior

| Route            | Interface                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `/`              | Redirects to `/overview`                                                                                                 |
| `/overview`      | Metric columns, Helsinki map, published-location layer, honest insights/activity empty states, API liveness              |
| `/parking-spots` | Candidates / Under review / Published / Rejected; paginated table, filters, selection, map/list toggle and detail drawer |
| `/moderation`    | Pending / Flagged / Approved / Rejected; real community empty states and future evidence-review panel                    |
| `/analytics`     | Data-quality report inventory with distinct units; future behavioral analytics clearly unavailable                       |
| `/data-sources`  | OSM and Helsinki dataset panels, source detail drawers, attribution, limitations and import-history empty state          |
| `/settings`      | Working local table-density preference, data mode, reset confirmation, read-only policy, proposed roles and auth status  |

Unknown routes have a recovery link. Log out is disabled and explicitly says authentication is not configured. The mobile sidebar uses a native modal drawer. Drawers trap focus through the native dialog element, support Escape, and restore focus to their trigger. Controls have visible keyboard focus and labels; tables scroll inside their containers.

On desktop, the five main inspection pages use tighter spacing and a map height that responds to the viewport. Candidate pagination adapts to available screen height, keeping every record reachable without stretching the page. The current content is checked at 1366×768, 1440×900 and 1920×1080 in live and demo modes. Additional content can still scroll normally; Settings and smaller screens retain their natural scrolling layouts.

## Environment

| Variable             | Default                                                         | Purpose                                                                                          |
| -------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `VITE_API_BASE_URL`  | `/backend`                                                      | Local proxy path, or an absolute HTTP(S) API origin with no credentials, path, query or fragment |
| `API_PROXY_TARGET`   | `http://localhost:3001`                                         | Vite development-server target; not included in browser code                                     |
| `VITE_MAP_STYLE_URL` | `https://basemaps.cartocdn.com/gl/positron-gl-style/style.json` | Light map style with OSM / CARTO attribution                                                     |

All `VITE_` values are public browser configuration. Never place database passwords, service-role keys or other secrets in them. `.env` and local environment variants are ignored; `.env.example` is safe to commit. Restart Vite after environment changes.

The local proxy solves the existing backend's lack of dashboard CORS configuration **only for existing public reads**. Its path and method allowlist permits `GET /health`, `GET /api/parking-spots`, and UUID-based published detail reads. It does not proxy admin/reporting routes or mutations, remove origin guards, add forwarded headers, or change the backend. `/health/db` is not used: liveness is labeled separately from database and import health.

`npm run preview` serves the production files without this development proxy. For preview against a backend, build with an absolute `VITE_API_BASE_URL` whose API explicitly allows the preview origin, or supply a trusted same-origin read-only reverse proxy. Production hosting and CORS changes are outside Phase 5.3A.

## Real data and demo data

The default is **live mode**, even after reload. There is no automatic fixture fallback when a request fails.

Live mode calls only contracts inspected in the adjacent `Freepark-backend` repository:

| Endpoint                                                                      | Use                                                              |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /health`                                                                 | Public API liveness only                                         |
| `GET /api/parking-spots?lat=60.1699&lon=24.9384&radius=5000&limit=…&offset=…` | Published canonical locations within 5 km of Helsinki centre     |
| `GET /api/parking-spots/:id`                                                  | Fresh, published-only detail validation when a live drawer opens |

The count returned by geographic search is **not a Helsinki-wide total**. Every relevant metric labels its 5 km scope. Overview requests one row for the count and up to 25 for the map; the table requests ten per page, with no unbounded fetching. The public backend currently orders by distance and supports neither text/source/status filtering nor arbitrary sorting, so these controls are explicitly disabled in live mode. Raw source candidates, original source IDs, source synchronization dates, audit events, duplicates and quality flags are not exposed by public search and remain unavailable.

Network/HTTP/schema errors remain errors; they never become zero-valued metrics. Responses are runtime-validated, requests time out after ten seconds, and browser credentials are omitted. Detail facts are hidden unless the detail endpoint confirms that the location is still public. Missing duration/disc/access fields remain unknown, rather than being interpreted as unrestricted parking.

**Demo mode** displays a persistent **Demo data** indicator. Its 17 synthetic classification fixtures are inspired by backend test cases (`test/review-fixtures.ts`, `test/parking-classification-fixtures.ts`), with invented fixture identifiers and clearly synthetic fixed timestamps. They include missing facts, conflicting access information, side-specific roadside observations, and conditional restrictions. They contain **no parking coordinates**, published records, real user accounts or moderation events. Demo counts are explicitly fixture counts; no live KPI measurements are displayed. All backend queries are disabled in demo mode. Only the table-density preference is persisted in browser storage.

The map uses GeoJSON source layers for Point/MultiPoint, LineString/MultiLineString and Polygon/MultiPolygon geometry, preserves WGS84 longitude/latitude coordinates, keeps roadside side information, colors OSM/City sources separately, highlights selection and connects map clicks to details. It uses no React DOM marker array. The overview map is explicitly limited to the requested results, not complete geographic coverage. Search demand, community spots and coverage-gap measurements are unavailable; no heatmap is invented. A map network/WebGL failure has a reload affordance and leaves tabular inspection accessible.

## Security boundaries

- The API client exposes only typed public GET operations; it has no mutation method.
- The existing development-only `/api/admin/data-quality/*` routes are never called or forwarded. Their localhost protections remain intact.
- No CLI invocation, database access, schema migration, import triggering or backend changes are included.
- Verify and Publish are disabled, with an explanation in the drawer. No fake operation succeeds.
- No passwords, local mock authentication, account provisioning or logout simulation are implemented.
- Source classifications are evidence, not human approval. Canonical published spots, OSM source records, City features and roadside side observations remain distinct units.
- This public-only frontend is not an admin security boundary. Protected data and operations must be authorized server-side in Phase 5.3B.

## Project structure

```text
src/
  app/                 Routes, error boundary, workspace mode and preferences
  api/                 Public GET client, synthetic fixtures and filtering
  components/
    layout/            Sidebar and responsive persistent shell
    ui/                Headers, metrics, filters, badges, tables, states, dialogs
    maps/              Lazy MapLibre wrapper, GeoJSON layers and selection
    parking/           Candidate / published-location detail drawer
  hooks/               TanStack Query public search, detail and health hooks
  pages/               Overview, Moderation, ParkingSpots, Analytics, DataSources, Settings
  styles/              Tokens, shared styles and responsive breakpoints
  types/               Validated public parking contracts and UI inspection model
  utils/               Missing-data and Europe/Helsinki date formatting
  test/                Test setup and public-contract fixture
e2e/                   Desktop and mobile browser workflows
design-references/     Supplied visual reference (not used as a rendered UI asset)
public/                FreePark favicon
```

## Validation

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
npm run format:check
```

Unit/component tests cover six-route navigation and active state, candidate filtering and sorting, pagination, missing data, honest empty states, API errors, detail interactions, explicit demo/live separation, geometry preservation, proposed auth state and read-only request boundaries.

Playwright uses the locally installed **Microsoft Edge** channel. Install Edge or change `channel` in `playwright.config.ts` to an installed Chromium browser. It starts and stops its own Vite server on port 5173 by default; set `PLAYWRIGHT_PORT` to a free port when a development server is already running. Browser tests use mocked public API responses and real MapLibre rendering; the map-render test needs access to the configured public basemap. They cover desktop/mobile routes, overflow, drawer keyboard dismissal and focus restoration, filtering, disabled publication, and network request methods. Browser artifacts are ignored under `test-results/` and `playwright-report/`.

No running backend or database is required for unit/component tests. Real backend smoke checks are separate from mocked UI tests.

## Phase 5.3B gaps

The following contracts must be designed and authorized in a later phase; no proposed URL is treated as an existing endpoint:

1. Supabase Auth integration, protected admin sessions, server-side role authorization, session expiry and real logout.
2. Bounded candidate list/detail APIs with text/source/status/geometry filters, stable sorting, pagination and totals per record unit.
3. Source metadata and import run history, including attribution/licenses, real synchronization timestamps, geometry errors and classification health.
4. Quality summaries, source comparison, conflicts, potential matches and complete verification/audit history.
5. Protected verification/publication actions with evidence validation, source-version safeguards and server-side authorization.
6. An authorized citywide canonical count and explicitly defined historical date-range reporting, if required.
7. Explicit dashboard origin/CORS policy and deployment configuration.

Community submissions, search-event collection, demand analytics and AI insights are separate future capabilities. They are not implemented in Phase 5.3A.
