import { Component, useEffect } from 'react'
import type { ReactNode } from 'react'
import { Navigate, Route, Routes, Link, useLocation } from 'react-router-dom'
import Layout from '../components/layout/Layout'
import Overview from '../pages/Overview/Overview'
import ParkingSpots from '../pages/ParkingSpots/ParkingSpots'
import DataSources from '../pages/DataSources/DataSources'
import Moderation from '../pages/Moderation/Moderation'
import Analytics from '../pages/Analytics/Analytics'
import Settings from '../pages/Settings/Settings'
import { PageHeader } from '../components/ui'
import { Login, AccessDenied, ProtectedRoutes } from '../auth/AuthRoutes'

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className="fatal-error">
        <h1>The workspace could not be displayed</h1>
        <p>Reload the application to reconnect. No server changes have been made.</p>
        <button className="button" onClick={() => window.location.reload()}>
          Reload workspace
        </button>
      </div>
    ) : (
      this.props.children
    )
  }
}
export default function App() {
  const location = useLocation()
  useEffect(() => {
    document.title = `${({ '/overview': 'Overview', '/parking-spots': 'Parking spots', '/moderation': 'Moderation', '/analytics': 'Analytics', '/data-sources': 'Data sources', '/settings': 'Settings' } as Record<string, string>)[location.pathname] || 'FreePark'} · FreePark Admin`
    const main = document.getElementById('main-content')
    if (main) {
      main.scrollTop = 0
      main.focus({ preventScroll: true })
    }
  }, [location.pathname])
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/access-denied" element={<AccessDenied />} />
      <Route element={<ProtectedRoutes />}>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/overview" replace />} />
          <Route path="overview" element={<Overview />} />
          <Route path="moderation" element={<Moderation />} />
          <Route path="parking-spots" element={<ParkingSpots />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="data-sources" element={<DataSources />} />
          <Route path="settings" element={<Settings />} />
          <Route
            path="*"
            element={
              <>
                <PageHeader
                  title="Page not found"
                  description="This route does not exist in the FreePark workspace."
                />
                <Link to="/overview" className="text-link">
                  Return to Overview
                </Link>
              </>
            }
          />
        </Route>
      </Route>
    </Routes>
  )
}
