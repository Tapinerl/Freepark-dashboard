import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App, { AppErrorBoundary } from './app/App'
import { WorkspaceProvider } from './app/Workspace'
import { AuthProvider } from './auth/AuthProvider'
import './styles/index.css'
const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false } },
})
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <WorkspaceProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </WorkspaceProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </AppErrorBoundary>
  </StrictMode>,
)
