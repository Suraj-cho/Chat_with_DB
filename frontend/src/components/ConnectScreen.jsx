import { useState } from 'react'
import { Database, Loader2, AlertCircle } from 'lucide-react'
import { connectDB } from '../api'
import api from '../api'

export default function ConnectScreen({ onConnected }) {
  const [dbType, setDbType] = useState('sql')

  // SQL states
  const [form, setForm] = useState({
    host: 'localhost',
    port: '3306',
    user: 'root',
    password: '',
    database: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // MongoDB states
  const [uri, setUri] = useState('')
  const [dbName, setDbName] = useState('')
  const [mongoLoading, setMongoLoading] = useState(false)
  const [mongoError, setMongoError] = useState('')

  const handleChange = (e) =>
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }))

  // SQL Connect - no logic change
  const handleConnect = async () => {
    setError('')
    setLoading(true)
    try {
      const res = await connectDB(form)
      localStorage.setItem("dbType", "sql")
      onConnected({ type: 'sql', overview: res.data.overview })
    } catch (err) {
      setError(err.response?.data?.detail || 'Connection failed. Check your credentials.')
    } finally {
      setLoading(false)
    }
  }

  // MongoDB Connect - no logic change
  const handleMongoConnect = async () => {
  setMongoError('')
  setMongoLoading(true)

  try {
    const res = await api.post("/connect_mongo", {
      uri: uri,
      db_name: dbName
    })

    localStorage.setItem("dbType", "mongo")

    if (res?.data?.collections) {
      onConnected({ type: 'mongo', collections: res.data.collections })
    } else {
      onConnected({ type: 'mongo' })
    }

  } catch (err) {
    setMongoError(err.response?.data?.detail || 'MongoDB connection failed. Check your URI.')
  } finally {
    setMongoLoading(false)
  }
}

  const sqlFields = [
    { name: 'host',     label: 'Host',          placeholder: 'localhost' },
    { name: 'port',     label: 'Port',          placeholder: '3306' },
    { name: 'user',     label: 'Username',      placeholder: 'root' },
    { name: 'password', label: 'Password',      placeholder: '••••••••', type: 'password' },
    { name: 'database', label: 'Database Name', placeholder: 'my_database' },
  ]

  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      style={{ background: 'radial-gradient(ellipse 80% 60% at 50% 0%, #1a1030 0%, #0a0a0f 70%)' }}
    >
      {/* Decorative grid */}
      <div
        className="fixed inset-0 opacity-5 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(#ffffff 1px, transparent 1px), linear-gradient(90deg, #ffffff 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative w-full max-w-md">

        {/* Header */}
        <div className="text-center mb-10">
          <div
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-5"
            style={{ background: 'linear-gradient(135deg, #7c3aed, #4f46e5)' }}
          >
            <Database size={28} className="text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Query Intelligence</h1>
          <p className="text-sm text-slate-400 mt-2">
            Connect your SQL or MongoDB database and chat with your data using AI
          </p>
        </div>

        {/* Card */}
        <div
          className="rounded-2xl p-8 border border-white/10"
          style={{ background: 'rgba(255,255,255,0.04)', backdropFilter: 'blur(20px)' }}
        >
          {/* SQL / MongoDB Toggle */}
          <div
            className="flex gap-1 mb-7 p-1 rounded-xl"
            style={{ background: 'rgba(255,255,255,0.05)' }}
          >
            {[
              { key: 'sql',   label: '⚡ SQL Database' },
              { key: 'mongo', label: '🍃 MongoDB' },
            ].map(({ key, label }) => (
              <button
                key={key}
                onClick={() => { setDbType(key); setError(''); setMongoError('') }}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200"
                style={
                  dbType === key
                    ? {
                        background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                        color: '#fff',
                        boxShadow: '0 0 20px rgba(124,58,237,0.3)',
                      }
                    : { color: '#94a3b8' }
                }
              >
                {label}
              </button>
            ))}
          </div>

          {/* ── SQL FORM ── */}
          {dbType === 'sql' && (
            <>
              <div className="space-y-4">
                {sqlFields.map((f) => (
                  <div key={f.name}>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
                      {f.label}
                    </label>
                    <input
                      type={f.type || 'text'}
                      name={f.name}
                      value={form[f.name]}
                      onChange={handleChange}
                      placeholder={f.placeholder}
                      className="w-full px-4 py-3 rounded-xl text-white text-sm placeholder-slate-600
                        focus:outline-none transition-all duration-200"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
                      onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
                      onBlur={(e)  => (e.target.style.borderColor = 'rgba(255,255,255,0.1)')}
                    />
                  </div>
                ))}
              </div>

              {error && (
                <div className="mt-4 flex items-start gap-2.5 p-3 rounded-xl"
                  style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)' }}>
                  <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                  <p className="text-sm text-red-300">{error}</p>
                </div>
              )}

              <button
                onClick={handleConnect}
                disabled={loading}
                className="mt-6 w-full py-3.5 rounded-xl font-semibold text-sm text-white
                  flex items-center justify-center gap-2 transition-all duration-200
                  disabled:opacity-60 disabled:cursor-not-allowed"
                style={{
                  background: loading ? 'rgba(124,58,237,0.4)' : 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                  boxShadow: loading ? 'none' : '0 0 30px rgba(124,58,237,0.3)',
                }}
              >
                {loading ? (
                  <><Loader2 size={16} className="animate-spin" /> Connecting…</>
                ) : (
                  'Connect to Database'
                )}
              </button>
            </>
          )}

          {/* ── MONGODB FORM ── */}
          {dbType === 'mongo' && (
            <>
              <div className="space-y-4">
                {[
                  { label: 'MongoDB URI',   value: uri,    setter: setUri,    placeholder: 'mongodb://localhost:27017' },
                  { label: 'Database Name', value: dbName, setter: setDbName, placeholder: 'my_mongo_db' },
                ].map(({ label, value, setter, placeholder }) => (
                  <div key={label}>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5 uppercase tracking-wider">
                      {label}
                    </label>
                    <input
                      value={value}
                      onChange={(e) => setter(e.target.value)}
                      placeholder={placeholder}
                      className="w-full px-4 py-3 rounded-xl text-white text-sm placeholder-slate-600
                        focus:outline-none transition-all duration-200"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
                      onFocus={(e) => (e.target.style.borderColor = '#7c3aed')}
                      onBlur={(e)  => (e.target.style.borderColor = 'rgba(255,255,255,0.1)')}
                    />
                  </div>
                ))}
              </div>

              {mongoError && (
                <div className="mt-4 flex items-start gap-2.5 p-3 rounded-xl"
                  style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)' }}>
                  <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                  <p className="text-sm text-red-300">{mongoError}</p>
                </div>
              )}

              <button
                onClick={handleMongoConnect}
                disabled={mongoLoading}
                className="mt-6 w-full py-3.5 rounded-xl font-semibold text-sm text-white
                  flex items-center justify-center gap-2 transition-all duration-200
                  disabled:opacity-60 disabled:cursor-not-allowed"
                style={{
                  background: mongoLoading ? 'rgba(124,58,237,0.4)' : 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                  boxShadow: mongoLoading ? 'none' : '0 0 30px rgba(124,58,237,0.3)',
                }}
              >
                {mongoLoading ? (
                  <><Loader2 size={16} className="animate-spin" /> Connecting…</>
                ) : (
                  'Connect to MongoDB'
                )}
              </button>
            </>
          )}
        </div>

        <p className="text-center text-xs text-slate-600 mt-6">
          Your credentials are used locally and never stored.
        </p>
      </div>
    </div>
  )
}