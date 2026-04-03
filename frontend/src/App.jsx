import { useState } from 'react'
import ConnectScreen from './components/ConnectScreen'
import Sidebar from './components/Sidebar'
import ChatWindow from './components/ChatWindow'

export default function App() {
  const [overview, setOverview] = useState(null)

  if (!overview) {
    return <ConnectScreen onConnected={setOverview} />
  }

  const dbLabel = overview.type === 'sql' ? 'SQL' : 'MongoDB'

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{ background: '#0a0a0f' }}
    >
      {/* Top bar */}
      <header
        className="h-12 shrink-0 flex items-center px-5 border-b border-white/8"
        style={{ background: 'rgba(255,255,255,0.02)' }}
      >
        <span className="text-sm font-semibold text-white tracking-tight">
          Query Intelligence
        </span>

        <span
          className="ml-3 text-xs px-2 py-0.5 rounded-full font-medium"
          style={
            overview.type === 'sql'
              ? { background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: '1px solid rgba(99,102,241,0.3)' }
              : { background: 'rgba(34,197,94,0.12)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.25)' }
          }
        >
          {overview.type === 'sql' ? '⚡' : '🍃'} {dbLabel}
        </span>

        <span
          className="ml-2 text-xs px-2 py-0.5 rounded-full"
          style={{ background: 'rgba(16,185,129,0.15)', color: '#34d399', border: '1px solid rgba(16,185,129,0.2)' }}
        >
          Connected
        </span>

        <button
          onClick={() => setOverview(null)}
          className="ml-auto text-xs text-slate-500 hover:text-slate-300 transition-colors"
        >
          Disconnect
        </button>
      </header>

      {/* Main layout — sidebar + chat side by side, fills full remaining height */}
      <div className="flex-1 flex min-h-0 w-full">
        <Sidebar overview={overview} />
        <ChatWindow dbType={overview.type} />
      </div>
    </div>
  )
}