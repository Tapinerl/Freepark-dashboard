import { useState } from 'react'
import { LockKeyhole, ShieldCheck } from 'lucide-react'
import { useWorkspace } from '../../app/Workspace'
import { Badge, ConfirmationDialog, PageHeader } from '../../components/ui'
export default function Settings() {
  const { mode, setMode, compact, setCompact } = useWorkspace()
  const [confirm, setConfirm] = useState(false)
  return (
    <>
      <PageHeader
        title="Settings"
        description="Workspace preferences and the current administrative safeguards."
      />
      <div className="settings-content">
        <section className="settings-section">
          <header>
            <h2>General</h2>
            <p>Interface preferences apply to this browser.</p>
          </header>
          <div>
            <div className="setting-row">
              <label htmlFor="dashboard-name">Dashboard name</label>
              <input id="dashboard-name" value="FreePark Admin · Helsinki" readOnly />
            </div>
            <div className="setting-row">
              <label htmlFor="compact-density">
                Compact table density<small>Reduce row spacing in inspection tables.</small>
              </label>
              <input
                id="compact-density"
                type="checkbox"
                role="switch"
                checked={compact}
                onChange={(event) => setCompact(event.target.checked)}
              />
            </div>
            <div className="setting-row">
              <span>
                Appearance<small>Light mode follows the FreePark design.</small>
              </span>
              <Badge>Light</Badge>
            </div>
            <button className="text-link" onClick={() => setConfirm(true)}>
              Reset interface preferences
            </button>
          </div>
        </section>
        <section className="settings-section" id="data-mode">
          <header>
            <h2>Data preferences</h2>
            <p>Live data and synthetic fixtures remain separate.</p>
          </header>
          <div>
            <fieldset className="mode-options">
              <legend className="sr-only">Data mode</legend>
              <label className={mode === 'live' ? 'selected' : ''}>
                <input
                  type="radio"
                  name="data-mode"
                  checked={mode === 'live'}
                  onChange={() => setMode('live')}
                />
                <span>
                  <strong>Live public data</strong>
                  <small>
                    Published parking search and API liveness. Unsupported admin data stays
                    unavailable.
                  </small>
                </span>
              </label>
              <label className={mode === 'demo' ? 'selected' : ''}>
                <input
                  type="radio"
                  name="data-mode"
                  checked={mode === 'demo'}
                  onChange={() => setMode('demo')}
                />
                <span>
                  <strong>Demo data</strong>
                  <small>
                    Synthetic candidate fixtures for interface review. No live measurements, real
                    parking coordinates or backend requests.
                  </small>
                </span>
              </label>
            </fieldset>
            <p className="settings-hint">
              Every page load starts in live mode. Demo mode never activates automatically after an
              API error.
            </p>
          </div>
        </section>
        <section className="settings-section">
          <header>
            <h2>Parking verification</h2>
            <p>Current backend publication safeguards.</p>
            <Badge>Read-only policy</Badge>
          </header>
          <div className="policy-panel">
            <ShieldCheck size={22} />
            <div>
              <h3>Explicit evidence and human approval</h3>
              <ul>
                <li>Fee and access must be documented as free and public.</li>
                <li>The exact geometry must match the approved evidence.</li>
                <li>A current human review and explicit approval are required.</li>
                <li>Changed source versions and expired reviews exclude publication.</li>
                <li>Conditional restrictions must not be treated as unconditional eligibility.</li>
              </ul>
              <p className="muted">Configuration changes require protected administrative APIs.</p>
            </div>
          </div>
        </section>
        <section className="settings-section">
          <header>
            <h2>User management</h2>
            <p>Accounts and permissions are planned.</p>
          </header>
          <div>
            <div className="role-list">
              {['Super admin', 'Parking reviewer', 'Community moderator', 'Read-only analyst'].map(
                (role) => (
                  <div key={role}>
                    <span>{role}</span>
                    <Badge>Proposed role</Badge>
                  </div>
                ),
              )}
            </div>
            <p className="settings-hint">
              These are proposed roles, not existing backend entitlements.
            </p>
          </div>
        </section>
        <section className="settings-section">
          <header>
            <h2>Authentication</h2>
            <p>Protected sessions will arrive in Phase 5.3B.</p>
          </header>
          <div className="policy-panel">
            <LockKeyhole size={21} />
            <div>
              <h3>Authentication is not configured</h3>
              <p>
                Supabase Auth and protected admin sessions are planned. Account operations and Log
                out remain unavailable until session handling is implemented.
              </p>
              <Badge>Not configured</Badge>
            </div>
          </div>
        </section>
      </div>
      {confirm && (
        <ConfirmationDialog
          title="Reset interface preferences?"
          onClose={() => setConfirm(false)}
          onConfirm={() => {
            setCompact(false)
            setConfirm(false)
          }}
        >
          This resets table density in this browser. It does not change server configuration.
        </ConfirmationDialog>
      )}
    </>
  )
}
