import { lazy, Suspense } from 'react'
import type { ComponentProps } from 'react'
import { LoadingState } from '../ui'
const Map = lazy(() => import('./ParkingMap'))
export default function MapView(props: ComponentProps<typeof Map>) {
  return (
    <Suspense
      fallback={
        <div className="map-frame">
          <LoadingState label="Loading Helsinki map…" />
        </div>
      }
    >
      <Map {...props} />
    </Suspense>
  )
}
