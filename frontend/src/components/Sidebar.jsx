import { useState } from 'react'
import { Database, ChevronRight, ChevronDown, Table2, Layers } from 'lucide-react'

export default function Sidebar({ overview }) {
  const [openItem, setOpenItem] = useState(null)

  // overview can be { type: 'sql', overview: {...} } or { type: 'mongo', collections: [...] }
  const isSQL   = overview?.type === 'sql'
  const isMongo = overview?.type === 'mongo'

  // SQL: list of [tableName, columns[]]
  const sqlTables = isSQL
    ? Object.entries(overview.overview || {}).filter(([k]) => k !== 'error')
    : []

  // MongoDB: list of collection name strings
  const mongoCollections = isMongo ? (overview.collections || []) : []

  const itemCount = isSQL ? sqlTables.length : mongoCollections.length
  const itemLabel = isSQL ? 'tables' : 'collections'

  return (
    <aside
      className="w-64 shrink-0 flex flex-col border-r border-white/8"
      style={{ background: 'rgba(255,255,255,0.02)' }}
    >
      {/* Header */}
      <div className="px-5 py-5 border-b border-white/8">
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, #7c3aed, #4f46e5)' }}
          >
            <Database size={14} className="text-white" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">
              {isSQL ? 'SQL Database' : 'MongoDB'}
            </p>
            <p className="text-xs text-slate-500">
              {itemCount} {itemLabel}
            </p>
          </div>
        </div>

        {/* DB type badge */}
        <div className="mt-3">
          <span
            className="text-xs px-2.5 py-1 rounded-full font-medium"
            style={
              isSQL
                ? { background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: '1px solid rgba(99,102,241,0.3)' }
                : { background: 'rgba(34,197,94,0.12)', color: '#4ade80', border: '1px solid rgba(34,197,94,0.25)' }
            }
          >
            {isSQL ? '⚡ SQL' : '🍃 MongoDB'}
          </span>
        </div>
      </div>

      {/* Table / Collection list */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">

        {/* ── SQL Tables ── */}
        {isSQL && sqlTables.map(([table, columns]) => (
          <div key={table}>
            <button
              onClick={() => setOpenItem(openItem === table ? null : table)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg
                text-left text-sm text-slate-300 hover:text-white hover:bg-white/6
                transition-all duration-150"
            >
              <div className="flex items-center gap-2.5">
                <Table2 size={13} className="text-violet-400 shrink-0" />
                <span className="font-medium truncate">{table}</span>
              </div>
              {openItem === table
                ? <ChevronDown size={13} className="text-slate-500 shrink-0" />
                : <ChevronRight size={13} className="text-slate-600 shrink-0" />}
            </button>

            {openItem === table && (
              <div className="ml-3 pl-4 border-l border-white/8 mt-1 mb-2 space-y-0.5">
                {columns.map((col) => (
                  <div key={col} className="flex items-center gap-2 px-2 py-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-violet-500/50 shrink-0" />
                    <span className="text-xs text-slate-400 font-mono truncate">{col}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {/* ── MongoDB Collections ── */}
        {isMongo && mongoCollections.map((col) => (
          <div key={col}>
            <button
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg
                text-left text-sm text-slate-300 hover:text-white hover:bg-white/6
                transition-all duration-150"
            >
              <Layers size={13} className="text-emerald-400 shrink-0" />
              <span className="font-medium truncate">{col}</span>
            </button>
          </div>
        ))}

        {/* Empty state */}
        {itemCount === 0 && (
          <p className="text-xs text-slate-600 px-3 py-4 text-center">
            No {itemLabel} found
          </p>
        )}
      </div>
    </aside>
  )
}