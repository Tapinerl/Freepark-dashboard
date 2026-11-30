import { useState } from 'react'
import { LockKeyhole, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { useDashboard } from '../../hooks/useAdmin'
import { useWorkspace } from '../../app/Workspace'
import { Badge, ConfirmationDialog, PageHeader } from '../../components/ui'
export default function Settings() {
  const { mode, setMode, compact, setCompact } = useWorkspace()
  const auth = useAuth()
  const backend = useDashboard()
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
                  <strong>Live authenticated data</strong>
                  <small>
                    Backend candidate inspection, reviews, source inventory and publication
                    workflows.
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
            <Badge>Backend-enforced policy</Badge>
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
            <h2>Account and permissions</h2>
            <p>Backend membership is authoritative.</p>
          </header>
          <div className="role-list">
            <div>
              <span>Account</span>
              <span>{auth.email || 'Authenticated account'}</span>
            </div>
            <div>
              <span>Membership role</span>
              <Badge>{auth.member?.role}</Badge>
            </div>
            <div>
              <span>Permissions</span>
              <p>
                {auth.member?.role === 'admin'
                  ? 'Inspect, create reviews, attach evidence, decide, approve, publish, unpublish and retire.'
                  : 'Inspect all supported admin data. Mutations are unavailable.'}
              </p>
            </div>
          </div>
        </section>
        <section className="settings-section">
          <header>
            <h2>Authentication</h2>
            <p>Supabase identity and protected Fastify access.</p>
          </header>
          <div className="policy-panel">
            <LockKeyhole size={21} />
            <div>
              <h3>Authenticated account</h3>
              <dl className="facts">
                <div>
                  <dt>Supabase project connection</dt>
                  <dd>Valid session restored / signed in</dd>
                </div>
                <div>
                  <dt>Backend membership</dt>
                  <dd>{auth.status === 'ready' ? 'Authorized by /me' : 'Checking'}</dd>
                </div>
                <div>
                  <dt>Backend API connection</dt>
                  <dd>
                    {mode === 'demo'
                      ? 'Live inventory checks paused in demo'
                      : backend.isSuccess
                        ? 'Connected'
                        : backend.isError
                          ? 'Unavailable'
                          : 'Checking…'}
                  </dd>
                </div>
                <div>
                  <dt>Identity issuer</dt>
                  <dd>{auth.member?.issuer}</dd>
                </div>
              </dl>
              <button className="button" onClick={auth.recheck}>
                Recheck membership
              </button>
              <p className="muted">
                Sign out using the sidebar. Protected caches are cleared; interface preferences
                remain local.
              </p>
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
