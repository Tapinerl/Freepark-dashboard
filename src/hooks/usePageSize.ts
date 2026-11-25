import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

function desktopPageSize() {
  if (window.innerWidth < 1200 || window.innerHeight < 700) return 10
  // Leave room for headings, metrics, filters, selection, pagination and the policy note.
  return Math.max(3, Math.min(10, Math.floor((window.innerHeight - 520) / 60)))
}

export function usePageSize() {
  return useSyncExternalStore(subscribe, desktopPageSize, () => 10)
}
