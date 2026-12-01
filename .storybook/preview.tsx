import type { Preview } from '@storybook/react-vite'
import { useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { createClient } from '@supabase/supabase-js'
import { mswLoader } from 'msw-storybook-addon/csf3'
import { WorkspaceProvider } from '../src/app/Workspace'
import { AuthProvider } from '../src/auth/AuthProvider'
import '../src/styles/index.css'
import { mswHandlers, authOrigin } from './msw-handlers'

// Use the real SDK with an in-memory session; stories never use a developer's account.
const client = createClient(authOrigin, 'storybook-public-key', {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
})

const preview: Preview = {
  decorators: [
    function Runtime(Story, context) {
      const [queryClient] = useState(
        () =>
          new QueryClient({
            defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
          }),
      )
      return (
        <QueryClientProvider client={queryClient}>
          <MemoryRouter key={context.id} initialEntries={[context.parameters.route ?? '/overview']}>
            <WorkspaceProvider>
              <AuthProvider client={client}>
                <Story />
              </AuthProvider>
            </WorkspaceProvider>
          </MemoryRouter>
        </QueryClientProvider>
      )
    },
  ],
  loaders: [mswLoader()],
  async beforeEach({ msw }) {
    msw.use(...mswHandlers)
    const previousCompact = localStorage.getItem('freepark:compact')
    localStorage.setItem('freepark:compact', 'false')
    const { error } = await client.auth.signInWithPassword({
      email: 'reviewer@storybook.invalid',
      password: 'storybook-only',
    })
    if (error) throw error
    return () => {
      if (previousCompact === null) localStorage.removeItem('freepark:compact')
      else localStorage.setItem('freepark:compact', previousCompact)
    }
  },
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },

    a11y: {
      // 'todo' - show a11y violations in the test UI only
      // 'error' - fail CI on a11y violations
      // 'off' - skip a11y checks entirely
      test: 'todo',
    },
  },
}

export default preview
