# FreePark Admin · Helsinki

FreePark Admin is a dashboard for inspecting and managing free-parking data in Helsinki. Administrators can review imported candidates, record evidence, and verify, approve, and publish parking locations through the FreePark backend.

The dashboard includes:

- An overview with inventory metrics and a map of published locations.
- Map-based discovery of source-reported free parking, with access, fee, and duration filters.
- Evidence-based review and publication workflows.
- Source inventory, import history, and parking analytics.

Built with React, TypeScript, Vite, Supabase authentication, and MapLibre. Read-only members can inspect data; publication requires administrator access and backend validation.

## Run locally

You need Node.js **22.13+**, npm, a running FreePark backend, and a Supabase account with FreePark backend membership. The backend must use the same Supabase project and allow `http://127.0.0.1:5173` in `ADMIN_CORS_ORIGINS`.

### 1. Start the backend

In your FreePark backend checkout, using its existing configuration:

```powershell
# Start local PostGIS if it is stopped.
docker compose up -d --wait
npm run dev
```

### 2. Configure the dashboard

In the repository root directory (the one containing `package.json`):

```powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Edit `.env` with your development configuration:

| Variable                        | Purpose                                                                |
| ------------------------------- | ---------------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | Supabase project URL.                                                  |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public browser key for that project.                                   |
| `VITE_ADMIN_API_BASE_URL`       | Backend origin, normally `http://127.0.0.1:3001`.                      |
| `API_PROXY_TARGET`              | Backend target for public map reads, normally `http://127.0.0.1:3001`. |

Keep the remaining defaults in `.env.example` unless your setup needs them changed. All `VITE_` values are public; never put secret or service-role keys in them.

### 3. Start the dashboard

```powershell
npm run dev -- --port 5173 --strictPort
```

Open **http://127.0.0.1:5173** and sign in. Keep the backend and dashboard running. Restart Vite after changing `.env`.

To build and preview the production bundle locally:

```powershell
npm run build
npm run preview
```

See [DOCUMENTATION.md](DOCUMENTATION.md) for the full configuration reference, authentication, review workflows, API integration, testing, and known limitations.
