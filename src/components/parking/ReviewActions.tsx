import { useRef, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { useWorkspace } from '../../app/Workspace'
import { useRefreshAdmin } from '../../hooks/useAdmin'
import { AdminError } from '../../api/admin'
import type { Action, ActionBodies, ReviewDetail } from '../../api/admin'
import { reasonSchema } from '../../api/reviewValidation'
import type { Evidence } from '../../api/reviewValidation'
import { decisionBody } from '../../api/adminContract'
import { z } from 'zod'
import EvidenceForm from './EvidenceForm'
import GeometryForm from './GeometryForm'
import type { CorrectedGeometry } from './GeometryForm'
import QuickPublish from './QuickPublish'

const consequences: Record<Action, string> = {
  evidence:
    'Attach evidence. This returns the review to pending and removes any publication. It does not verify or approve parking.',
  geometry:
    'Correct the review geometry. This returns the review to pending and removes publication. Evidence and backend validation remain required.',
  decision:
    'Record a review decision. A non-verified decision removes publication. Verification alone does not approve or publish.',
  approve: 'Create or link an unpublished canonical draft. Approval does not make parking public.',
  publish:
    'Make the canonical parking location visible through public search, only if all current backend safeguards pass.',
  unpublish:
    'Hide the canonical location from public search. This does not reject or alter the imported source record.',
  retire:
    'Permanently retire this canonical review and remove public visibility. Retirement is terminal.',
}
export default function ReviewActions({
  detail,
  reload,
  refreshing = false,
  onRejected,
}: {
  detail: ReviewDetail
  reload: () => Promise<unknown>
  refreshing?: boolean
  onRejected?: () => void
}) {
  const auth = useAuth()
  const { mode } = useWorkspace()
  const refresh = useRefreshAdmin()
  const [action, setAction] = useState<Action | null>(null)
  const [manualBusy, setBusy] = useState(false)
  const [quickBusy, setQuickBusy] = useState(false)
  const busy = manualBusy || quickBusy
  const inFlight = useRef(false)
  const [notice, setNotice] = useState('')
  const [failed, setFailed] = useState(false)
  const [reset, setReset] = useState(0)
  const [decision, setDecision] = useState<'pending_review' | 'rejected'>('pending_review')
  const [toolsOpen, setToolsOpen] = useState(false)
  const terminal = detail.history.some((row) => row.action === 'retire')
  async function execute<K extends Action>(selected: K, body: ActionBodies[K]) {
    if (inFlight.current || refreshing || mode !== 'live' || auth.member?.role !== 'admin') return
    inFlight.current = true
    setBusy(true)
    setNotice('')
    try {
      const response = await auth.api.act(detail.review.id, selected, body)
      setAction(null)
      setFailed(false)
      setNotice(`Saved ${selected}. Backend returned review version ${response.data.version}.`)
      await refresh()
      await reload()
      if (selected === 'decision' && 'state' in body && body.state === 'rejected') onRejected?.()
    } catch (error) {
      setFailed(true)
      setAction(null)
      setReset((v) => v + 1)
      setNotice(
        (error as Error).message +
          (error instanceof AdminError && error.status === 409
            ? ' The current review is being reloaded. Inspect it and select your action again.'
            : ' Inspect the current review and audit before attempting another action.'),
      )
      await refresh()
      await reload()
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  if (mode !== 'live' || auth.member?.role !== 'admin')
    return (
      <p className="safeguard-panel">
        Read only. Backend membership permits inspection; only administrators can change reviews.
      </p>
    )
  return (
    <section className="safeguard-panel">
      <h3>Review operations</h3>
      {!terminal && (
        <QuickPublish
          detail={detail}
          refreshing={refreshing || manualBusy}
          onBusyChange={setQuickBusy}
          reload={reload}
        />
      )}
      {!terminal && (
        <button
          className="button"
          disabled={busy || refreshing}
          onClick={() => {
            setDecision('rejected')
            setAction('decision')
            setNotice('')
          }}
        >
          Reject candidate
        </button>
      )}
      <details
        className="individual-review-tools"
        open={toolsOpen || action !== null}
        onToggle={(event) => setToolsOpen(event.currentTarget.open)}
      >
        <summary>Individual review actions</summary>
        <p>
          Use these tools for corrections, separate decisions or visibility changes. Backend policy
          remains authoritative.
        </p>
        <ol className="review-steps">
          <li>Inspect source information.</li>
          <li>Add genuine evidence and cited references.</li>
          <li>Check location, duration and restrictions; correct geometry only with support.</li>
          <li>Record verification or rejection.</li>
          <li>Approve an eligible verified draft.</li>
          <li>Explicitly publish only after backend checks pass.</li>
        </ol>
        {terminal ? (
          <p>This review has been retired. Retirement is terminal.</p>
        ) : (
          <div className="action-buttons">
            {(
              [
                'evidence',
                'geometry',
                'decision',
                'approve',
                'publish',
                'unpublish',
                'retire',
              ] as const
            ).map((value) => (
              <button
                className="button"
                key={value}
                disabled={busy || refreshing}
                onClick={() => {
                  setAction(value)
                  setDecision('pending_review')
                  setNotice('')
                }}
              >
                {
                  {
                    evidence: 'Add evidence',
                    geometry: 'Correct geometry',
                    decision: 'Make decision',
                    approve: 'Approve',
                    publish: 'Publish',
                    unpublish: 'Unpublish',
                    retire: 'Retire',
                  }[value]
                }
              </button>
            ))}
          </div>
        )}
        {refreshing && (
          <p role="status">Review operations pause until current inspection is loaded.</p>
        )}
        {notice && <p role={failed ? 'alert' : 'status'}>{notice}</p>}
        {action && (
          <ActionForm
            key={`${action}:${decision}:${detail.review.version}:${reset}`}
            action={action}
            detail={detail}
            busy={busy || refreshing}
            onCancel={() => setAction(null)}
            execute={execute}
            initialDecision={decision}
          />
        )}
      </details>
    </section>
  )
}
function ActionForm({
  action,
  detail,
  busy,
  onCancel,
  execute,
  initialDecision = 'pending_review',
}: {
  action: Action
  detail: ReviewDetail
  busy: boolean
  onCancel: () => void
  execute: <K extends Action>(action: K, body: ActionBodies[K]) => Promise<void>
  initialDecision?: 'pending_review' | 'rejected'
}) {
  const [reason, setReason] = useState('')
  const [justification, setJustification] = useState('')
  const [evidence, setEvidence] = useState<Evidence | null>(null)
  const [geometry, setGeometry] = useState<CorrectedGeometry | null>(null)
  const [state, setState] = useState<z.infer<typeof decisionBody>['state']>(initialDecision)
  const [spot, setSpot] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [ack, setAck] = useState(false)
  const valid =
    reasonSchema.safeParse(reason).success &&
    (action !== 'evidence' || evidence !== null) &&
    (action !== 'geometry' ||
      (geometry !== null && reasonSchema.safeParse(justification).success)) &&
    (action !== 'approve' || !spot || z.uuid().safeParse(spot).success)
  const command = { expectedVersion: detail.review.version, reason: reason.trim() }
  async function submit() {
    if (!valid || !ack || busy) return
    if (action === 'evidence' && evidence) await execute(action, { ...command, evidence })
    else if (action === 'geometry' && geometry)
      await execute(action, { ...command, geometry, justification })
    else if (action === 'decision') await execute(action, { ...command, state })
    else if (action === 'approve')
      await execute(action, { ...command, ...(spot ? { existingSpotId: spot } : {}) })
    else if (action === 'publish' || action === 'unpublish' || action === 'retire')
      await execute(action, command)
  }
  return (
    <form
      className="review-form"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) setConfirm(true)
      }}
    >
      <fieldset disabled={busy || confirm}>
        <legend>
          {action.replaceAll('_', ' ')} · version {detail.review.version}
        </legend>
        <p>{consequences[action]}</p>
        {action === 'evidence' && (
          <EvidenceForm conflicts={detail.conflicts} onChange={setEvidence} />
        )}
        {action === 'geometry' && (
          <>
            <GeometryForm detail={detail} onChange={setGeometry} />
            <label>
              Geometry justification
              <textarea
                required
                minLength={20}
                maxLength={4000}
                value={justification}
                onChange={(event) => setJustification(event.target.value)}
              />
            </label>
          </>
        )}
        {action === 'decision' && (
          <label>
            Decision state
            <select
              value={state}
              onChange={(event) => setState(event.target.value as typeof state)}
            >
              {[
                'pending_review',
                'needs_more_evidence',
                'verified',
                'rejected',
                'recheck_required',
              ].map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
        )}
        {action === 'approve' && (
          <label>
            Existing unpublished draft spot UUID (optional)
            <input value={spot} onChange={(event) => setSpot(event.target.value)} />
          </label>
        )}
        <label>
          Reason (20–4000 characters)
          <textarea
            required
            minLength={20}
            maxLength={4000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <button className="button button-primary" disabled={!valid} type="submit">
          Review {action} action
        </button>
      </fieldset>
      {confirm && (
        <div className="action-confirmation" role="group" aria-label={`Confirm ${action}`}>
          <h4>Confirm {action}</h4>
          <p>{consequences[action]}</p>
          <p>
            Review {detail.review.id} · expected version {detail.review.version}
          </p>
          <p>Reason: {reason}</p>
          <label>
            <input
              type="checkbox"
              checked={ack}
              onChange={(event) => setAck(event.target.checked)}
              disabled={busy}
            />
            I have inspected the current evidence, geometry and consequences.
          </label>
          <button
            type="button"
            className="button button-primary"
            disabled={!ack || busy}
            onClick={() => void submit()}
          >
            {busy ? 'Submitting…' : `Confirm ${action}`}
          </button>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => {
              setConfirm(false)
              setAck(false)
            }}
          >
            Edit action
          </button>
        </div>
      )}
      <button type="button" className="text-link" disabled={busy} onClick={onCancel}>
        Cancel action
      </button>
    </form>
  )
}
