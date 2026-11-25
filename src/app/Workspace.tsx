import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'

type Workspace = {
  mode: 'live' | 'demo'
  setMode: (mode: 'live' | 'demo') => void
  compact: boolean
  setCompact: (value: boolean) => void
}
const Context = createContext<Workspace | null>(null)
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<'live' | 'demo'>('live')
  const [compact, setCompactValue] = useState(() => {
    try {
      return localStorage.getItem('freepark:compact') === 'true'
    } catch {
      return false
    }
  })
  function setCompact(value: boolean) {
    setCompactValue(value)
    try {
      localStorage.setItem('freepark:compact', String(value))
    } catch {
      /* Preference remains in memory when storage is blocked. */
    }
  }
  return <Context value={{ mode, setMode, compact, setCompact }}>{children}</Context>
}
// Kept with its provider to make workspace state easy to find.
// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace() {
  const context = useContext(Context)
  if (!context) throw new Error('WorkspaceProvider is required')
  return context
}
