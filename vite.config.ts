import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // Admin CORS allows this origin; silently choosing another port breaks sign-in.
      strictPort: true,
      proxy: {
        // No admin routes and no mutations can pass through this development proxy.
        '^/backend/(health|api/parking-spots)': {
          target: env.API_PROXY_TARGET || 'http://localhost:3001',
          changeOrigin: false,
          bypass(req, res) {
            const pathname = new URL(req.url || '/', 'http://localhost').pathname
            if (
              req.method !== 'GET' ||
              !/^\/backend\/(?:health|api\/parking-spots\/?|api\/parking-spots\/[0-9a-f-]{36})$/.test(
                pathname,
              )
            ) {
              if (res) {
                res.statusCode = 403
                res.end('Only public read-only endpoints are available.')
              }
              return false
            }
          },
          rewrite: (path) => path.replace(/^\/backend/, ''),
        },
      },
    },
    build: { chunkSizeWarningLimit: 1100 },
  }
})
