// Picks which screen to show from the address bar (#/, #/queue, #/handover, #/patient/P08, #/discharge/T002…).
// Using the URL "hash" keeps the browser Back button working without a router library.
import { useEffect, useState } from 'react'
import { Header, type Screen } from './components/Header'
import { PageSkeleton, ScreenErrorBoundary } from './components/States'
import { DemoCrash, useDemoLoading } from './lib/demoState'
import { useNow } from './lib/timers'
import { Board } from './screens/Board'
import { DischargeDetail } from './screens/DischargeDetail'
import { HandoverBoard } from './screens/HandoverBoard'
import { HandoverHistory } from './screens/HandoverHistory'
import { HandoverPrint } from './screens/HandoverPrint'
import { Insights } from './screens/Insights'
import { MyQueue } from './screens/MyQueue'
import { Overview } from './screens/Overview'
import { PatientCard } from './screens/PatientCard'
import { PrintAll } from './screens/PrintAll'

const SIMPLE: Record<string, Screen> = {
  '#/overview': 'overview', '#/queue': 'queue', '#/insights': 'insights', '#/print': 'print',
  '#/handover': 'handover', '#/handover/history': 'history', '#/handover/print': 'handoverPrint',
}

function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash || '#/')
  useEffect(() => {
    const onChange = () => { setHash(window.location.hash || '#/'); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return hash
}

export default function App() {
  const now = useNow()
  const route = useHashRoute()
  const detailId = route.match(/^#\/discharge\/(.+)$/)?.[1]
  const patientId = route.match(/^#\/patient\/(.+)$/)?.[1]
  const screen: Screen = detailId ? 'detail' : patientId ? 'patient' : SIMPLE[route] ?? 'board'
  const loading = useDemoLoading()

  return (
    <>
      <Header now={now} screen={screen} />
      <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 md:px-8">
        {loading ? <PageSkeleton /> : (
          <ScreenErrorBoundary resetKey={route}>
            <DemoCrash />
            {screen === 'detail' && <DischargeDetail id={detailId!} now={now} />}
            {screen === 'queue' && <MyQueue now={now} />}
            {screen === 'insights' && <Insights />}
            {screen === 'print' && <PrintAll now={now} />}
            {screen === 'board' && <Board now={now} />}
            {screen === 'overview' && <Overview now={now} />}
            {screen === 'handover' && <HandoverBoard now={now} />}
            {screen === 'patient' && <PatientCard id={decodeURIComponent(patientId!)} now={now} />}
            {screen === 'history' && <HandoverHistory />}
            {screen === 'handoverPrint' && <HandoverPrint now={now} />}
          </ScreenErrorBoundary>
        )}
      </main>
    </>
  )
}
