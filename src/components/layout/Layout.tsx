import { useState } from 'react'
import {
  BarChart3,
  Database,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PanelLeftClose,
  ParkingSquare,
  Settings,
  X,
} from 'lucide-react'
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import { useWorkspace } from '../../app/Workspace'
import { Badge, DetailDrawer } from '../ui'
const navigation = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/moderation', label: 'Moderation', icon: ListChecks },
  { to: '/parking-spots', label: 'Parking spots', icon: ParkingSquare },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/data-sources', label: 'Data sources', icon: Database },
  { to: '/settings', label: 'Settings', icon: Settings },
]
function Sidebar({ close }: { close?: () => void }) {
  return (
    <>
      <Link
        to="/overview"
        className="brand"
        aria-label="FreePark Admin Helsinki home"
        onClick={close}
      >
        <span className="brand-mark">P</span>
        <span>
          <strong>FreePark</strong>
          <small>ADMIN · HELSINKI</small>
        </span>
      </Link>
      {close && (
        <button
          className="drawer-nav-close icon-button"
          onClick={close}
          aria-label="Close navigation"
        >
          <X size={20} />
        </button>
      )}
      <nav className="primary-nav" aria-label="Main navigation">
        {navigation.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} onClick={close}>
            <Icon size={19} strokeWidth={1.6} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <span className="local-workspace">
          <span /> Read-only workspace
        </span>
        <button className="logout" disabled aria-describedby="logout-help">
          <LogOut size={18} aria-hidden="true" />
          Log out
        </button>
        <p id="logout-help">Authentication is not configured.</p>
      </div>
    </>
  )
}
export default function Layout() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const { mode, setMode, compact } = useWorkspace()
  return (
    <div className={`app-shell ${compact ? 'compact' : ''}`}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <aside className="sidebar">
        <Sidebar />
      </aside>
      <div className="mobile-bar">
        <button
          className="icon-button"
          aria-label="Open navigation"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Menu size={22} />
        </button>
        <span>
          FreePark <small>ADMIN · HELSINKI</small>
        </span>
        <PanelLeftClose size={18} aria-hidden="true" />
      </div>
      {open && (
        <DetailDrawer title="Navigation" onClose={() => setOpen(false)}>
          <div className="mobile-navigation">
            <Sidebar close={() => setOpen(false)} />
          </div>
        </DetailDrawer>
      )}
      <main
        id="main-content"
        className="main-content"
        data-page={pathname.split('/')[1]}
        tabIndex={-1}
      >
        <div className={`workspace-status ${mode === 'demo' ? 'is-demo' : ''}`}>
          <Badge tone={mode === 'demo' ? 'warning' : 'neutral'}>
            {mode === 'demo' ? 'Demo data' : 'Public data · read-only'}
          </Badge>
          {mode === 'demo' ? (
            <>
              <span>Synthetic fixtures. No live measurements or mutations.</span>
              <button className="text-link" onClick={() => setMode('live')}>
                Return to live data
              </button>
            </>
          ) : (
            <Link to="/settings#data-mode" className="text-link">
              Data preferences
            </Link>
          )}
        </div>
        <Outlet />
      </main>
    </div>
  )
}
