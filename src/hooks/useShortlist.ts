import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { useWorkspace } from '../app/Workspace'
import { useAdminQuery } from './useAdmin'
import {
  candidateRef,
  isFreeCandidate,
  readShortlist,
  removeShortlist,
  restoreCandidate,
  sampleFreeCandidates,
  saveShortlist,
  shortlistStorageKey,
} from '../api/shortlist'
import type { ShortlistState } from '../api/shortlist'
import { candidateKey } from '../types/parking'
import { boundedMap } from '../utils/async'
export function useShortlist(enabled = true) {
  const { api, member } = useAuth(),
    { mode } = useWorkspace()
  const key = shortlistStorageKey(member || { issuer: '', subject: '' })
  const [initial] = useState(() => readShortlist(key))
  const [state, setState] = useState(initial.state)
  const [warning, setWarning] = useState(initial.warning)
  const [replenish, setReplenish] = useState(0)
  const committedRefill = useRef(0)
  const cache = useQueryClient()
  const query = useAdminQuery(
    ['shortlist', replenish],
    async (signal) => {
      if (!state.initialized) return sampleFreeCandidates(api, state.excluded, [], 0, signal)
      const cachedApi = {
        ...api,
        candidate: async (kind: Parameters<typeof api.candidate>[0], id: string) => {
          // Each restoration owns its signal. Sharing an in-flight nested query can reuse
          // a cancelled request during StrictMode remounts. Cache only validated live results.
          const detail = await api.candidate(kind, id, signal)
          if (!signal.aborted)
            cache.setQueryData(
              ['admin', member?.issuer, member?.subject, mode, 'candidate', kind, id],
              detail,
            )
          return detail
        },
      }
      const saved = await boundedMap(state.selected, (ref) =>
        restoreCandidate(cachedApi, ref, signal),
      )
      const rows = saved.filter((row) => row !== null)
      if (replenish === committedRefill.current)
        return { rows, scanned: rows.length, hasMore: true }
      let sample = await sampleFreeCandidates(
        api,
        state.excluded,
        rows.filter(isFreeCandidate),
        0,
        signal,
      )
      if (sample.rows.length < 10 && state.nextPage > 0 && state.nextPage <= 500)
        sample = await sampleFreeCandidates(
          api,
          state.excluded,
          sample.rows,
          state.nextPage,
          signal,
        )
      return sample
    },
    enabled,
    0,
    true,
  )
  useEffect(() => {
    if (!query.data || query.isPlaceholderData || mode !== 'live' || !enabled) return
    const next: ShortlistState = {
      ...state,
      initialized: true,
      selected: query.data.rows
        .filter((row) => !state.excluded.includes(candidateKey(row)))
        .map(candidateRef),
      nextPage: Math.min(500, state.nextPage + 1),
    }
    if (!state.initialized || replenish !== committedRefill.current) {
      committedRefill.current = replenish
      setState(next)
      setWarning(saveShortlist(key, next))
    }
    // Commit only a completed server result, not every preference render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.dataUpdatedAt])
  function commit(next: ShortlistState) {
    setState(next)
    setWarning(saveShortlist(key, next))
  }
  const editable = member?.role === 'admin' && mode === 'live'
  return {
    ...query,
    state,
    warning,
    rows: (query.data?.rows || []).filter(
      (row) =>
        !state.excluded.includes(candidateKey(row)) &&
        (!state.initialized ||
          state.selected.some((ref) => candidateKey(ref) === candidateKey(row))),
    ),
    remove: (id: string) => {
      if (!editable) return false
      try {
        commit(removeShortlist(state, id))
        return true
      } catch (error) {
        setWarning(error instanceof Error ? error.message : 'The shortlist could not be updated.')
        return false
      }
    },
    rememberReview: (id: string, reviewId: string) => {
      if (Object.keys(state.reviews).length >= 1000 && !state.reviews[id]) {
        setWarning(
          'The browser has reached its 1,000 saved review-link limit. Find the new review in Under review.',
        )
        return
      }
      if (editable) commit({ ...state, reviews: { ...state.reviews, [id]: reviewId } })
    },
    refill: () => {
      if (editable && !query.isFetching) setReplenish((value) => value + 1)
    },
  }
}
