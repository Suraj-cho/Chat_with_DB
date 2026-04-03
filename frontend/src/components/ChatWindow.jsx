import { useState, useRef, useEffect } from 'react'
import { Send, Bot, User, Sparkles } from 'lucide-react'
import { sendChat, sendMongoChat } from '../api'
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, Legend, PieChart, Pie, Cell 
} from 'recharts'

function TypingIndicator() {
  return (
    <div className="flex items-end gap-3 msg-enter">
      <div className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
        style={{ background: 'linear-gradient(135deg, #7c3aed, #4f46e5)' }}>
        <Bot size={15} className="text-white" />
      </div>
      <div className="px-4 py-3 rounded-2xl rounded-bl-sm"
        style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="flex items-center gap-1.5 h-4">
          <span className="w-2 h-2 rounded-full bg-violet-400 dot-1" />
          <span className="w-2 h-2 rounded-full bg-violet-400 dot-2" />
          <span className="w-2 h-2 rounded-full bg-violet-400 dot-3" />
        </div>
      </div>
    </div>
  )
}

// ── Markdown table parser (legacy fallback) ──────────────────────────────────
function parseMarkdownTable(text) {
  const lines = text.split("\n").filter(line => line.trim().startsWith("|"))
  if (lines.length < 2) return null
  const headers = lines[0].split("|").map(h => h.trim()).filter(Boolean)
  const rows = lines.slice(2).map(line =>
    line.split("|").map(cell => cell.trim()).filter(Boolean)
  )
  return { headers, rows }
}

// ── Parse structured JSON from backend ──────────────────────────────────────
// Returns { headers, rows, query, answer } or null
function parseStructuredResponse(content) {
  if (typeof content !== 'string') return null
  try {
    // Find JSON object in the string (handles extra text around it)
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) return null

    const parsed = JSON.parse(match[0])

    // Must have columns + data arrays
    if (!Array.isArray(parsed.columns) || !Array.isArray(parsed.data)) return null
    if (parsed.columns.length === 0) return null

    return {
      headers: parsed.columns,
      rows: parsed.data.map(row =>
        Array.isArray(row) ? row.map(String) : []
      ),
      query: parsed.query || '',
      answer: parsed.answer || '',
    }
  } catch {
    return null
  }
}

// ── Chart data builder ───────────────────────────────────────────────────────
function buildChartData(headers, rows) {
  if (!rows || rows.length === 0) return []
  return rows.map(row => ({
    name: row[0] ?? '',
    value: Number(row[1]) || 0,
  }))
}

const PIE_COLORS = ["#22c55e", "#7c3aed", "#f59e42", "#38bdf8", "#f43f5e", "#fbbf24", "#a3e635"]

// ── Chart toggle buttons ─────────────────────────────────────────────────────
function ViewToggle({ view, setView, chartType, setChartType }) {
  const btn = (label, activeWhen, onClick) => (
    <button
      onClick={onClick}
      className={`px-3 py-1 text-xs rounded ${activeWhen ? "bg-violet-600 text-white" : "bg-gray-700 text-gray-300"}`}
    >
      {label}
    </button>
  )
  return (
    <div className="flex gap-2 mb-2 flex-wrap">
      {btn("Table",      view === "table",                        () => setView("table"))}
      {btn("Bar Chart",  view === "chart" && chartType === "bar",  () => { setView("chart"); setChartType("bar") })}
      {btn("Line Chart", view === "chart" && chartType === "line", () => { setView("chart"); setChartType("line") })}
      {btn("Pie Chart",  view === "chart" && chartType === "pie",  () => { setView("chart"); setChartType("pie") })}
    </div>
  )
}

// ── Table renderer ───────────────────────────────────────────────────────────
function DataTable({ headers, rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border border-gray-600 rounded-lg overflow-hidden text-xs">
        <thead className="bg-gray-800">
          <tr>
            {headers.map((h, i) => (
              <th key={i} className="px-3 py-2 text-left text-white border-b border-gray-600">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-gray-700">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-2 text-gray-200 border-b border-gray-700">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Chart renderer ───────────────────────────────────────────────────────────
function DataChart({ chartType, chartData }) {
  if (!chartData || chartData.length === 0) return null
  return (
    <div className="w-full h-64 mt-4">
      <ResponsiveContainer>
        {chartType === "bar" ? (
          <BarChart data={chartData}>
            <XAxis dataKey="name" stroke="#ffffff" tick={{ fill: "#ffffff", fontSize: 12 }} />
            <YAxis stroke="#ffffff" tick={{ fill: "#ffffff", fontSize: 12 }} />
            <Tooltip contentStyle={{ backgroundColor: "#1f2937", border: "none" }} labelStyle={{ color: "#fff" }} />
            <Bar dataKey="value" fill="#22c55e" />
          </BarChart>
        ) : chartType === "line" ? (
          <LineChart data={chartData}>
            <XAxis dataKey="name" stroke="#ffffff" tick={{ fill: "#ffffff", fontSize: 12 }} />
            <YAxis stroke="#ffffff" tick={{ fill: "#ffffff", fontSize: 12 }} />
            <Tooltip contentStyle={{ backgroundColor: "#1f2937", border: "none" }} labelStyle={{ color: "#fff" }} />
            <Line type="monotone" dataKey="value" stroke="#7c3aed" strokeWidth={3} dot={{ r: 5, fill: "#22c55e" }} />
            <Legend />
          </LineChart>
        ) : (
          <PieChart>
            <Tooltip contentStyle={{ backgroundColor: "#1f2937", border: "none" }} labelStyle={{ color: "#fff" }} />
            <Pie data={chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
              {chartData.map((_, idx) => (
                <Cell key={`cell-${idx}`} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
              ))}
            </Pie>
            <Legend />
          </PieChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}

// ── Message component ────────────────────────────────────────────────────────
function Message({ msg }) {
  const isUser = msg.role === 'user'
  const [view, setView] = useState("table")
  const [chartType, setChartType] = useState("bar")

  // Normalise content to string
  let rawContent = msg.content
  if (rawContent === null || rawContent === undefined) rawContent = ''
  else if (typeof rawContent !== 'string') rawContent = JSON.stringify(rawContent, null, 2)

  // Strip think tags
  const cleanContent = rawContent
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()

  // ── Try structured JSON first (new backend format) ──
  const structured = parseStructuredResponse(cleanContent)

  // ── Fallback: try markdown table ──
  const markdownTable = !structured ? parseMarkdownTable(cleanContent) : null

  // Resolve headers/rows from whichever parser succeeded
  const headers = structured?.headers ?? markdownTable?.headers ?? null
  const rows    = structured?.rows    ?? markdownTable?.rows    ?? null
  const hasTable = headers && rows && rows.length > 0

  const chartData = hasTable ? buildChartData(headers, rows) : []

  // SQL query to display
  const sqlQuery = structured?.query
    || cleanContent.match(/SQL:\s*([^\n]+)/i)?.[1]
    || null

  // Plain answer line (only from structured)
  const answerLine = structured?.answer || null

  return (
    <div className={`flex items-end gap-3 msg-enter ${isUser ? 'flex-row-reverse' : ''}`}>

      {/* Avatar */}
      <div
        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${isUser ? 'bg-slate-700' : ''}`}
        style={!isUser ? { background: 'linear-gradient(135deg, #7c3aed, #4f46e5)' } : {}}
      >
        {isUser
          ? <User size={15} className="text-slate-300" />
          : <Bot size={15} className="text-white" />}
      </div>

      {/* Message Box */}
      <div
        className={`max-w-[72%] px-4 py-3 text-sm leading-relaxed ${
          isUser
            ? 'rounded-2xl rounded-br-sm text-white whitespace-pre-wrap'
            : 'rounded-2xl rounded-bl-sm text-slate-200'
        }`}
        style={isUser
          ? { background: 'linear-gradient(135deg, #7c3aed, #4f46e5)' }
          : { background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}
      >
        {hasTable ? (
          <div className="mt-2 space-y-2">

            {/* View toggle */}
            <ViewToggle
              view={view} setView={setView}
              chartType={chartType} setChartType={setChartType}
            />

            {/* SQL query block */}
            {sqlQuery && (
              <div className="text-xs text-green-400 bg-black/40 px-3 py-2 rounded-lg border border-green-700 font-mono whitespace-pre-wrap">
                <strong>SQL:</strong> {sqlQuery}
              </div>
            )}

            {/* Table view */}
            {view === "table" && <DataTable headers={headers} rows={rows} />}

            {/* Chart view */}
            {view === "chart" && <DataChart chartType={chartType} chartData={chartData} />}

            {/* Plain answer */}
            {answerLine && (
              <p className="text-xs text-slate-400 mt-1">{answerLine}</p>
            )}

          </div>
        ) : (
          // No table — render plain text
          // If it looks like JSON (structured but no data), show the answer field
          <span className="whitespace-pre-wrap">
            {structured && structured.answer
              ? structured.answer
              : cleanContent}
          </span>
        )}
      </div>
    </div>
  )
}

// ── ChatWindow ───────────────────────────────────────────────────────────────
export default function ChatWindow() {
  const [messages, setMessages] = useState([
    { role: 'assistant', content: "Hello! I'm your AI data analyst. Ask me anything about your database — I'll write the SQL and give you a clear answer." }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const [dbType, setDbType] = useState("sql")

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => {
    const type = localStorage.getItem("dbType") || "sql"
    setDbType(type)
  }, [])

  const handleSend = async () => {
    const text = input.trim()
    if (!text || loading) return

    const userMsg = { role: 'user', content: text }
    setMessages((m) => [...m, userMsg])
    setInput('')
    setLoading(true)

    const history = messages
      .filter((_, i) => i > 0)
      .map((m) => ({
        question: m.role === "user" ? m.content : "",
        response: m.role === "assistant" ? m.content : ""
      }))

    try {
      let res
      if (dbType === "mongo") {
        res = await sendMongoChat({ message: text, chat_history: history, session_id: "default" })
      } else {
        res = await sendChat(text, history)
      }
      setMessages((m) => [...m, { role: 'assistant', content: res.data.response }])
    } catch (err) {
      const errMsg = err.response?.data?.detail || 'Something went wrong. Please try again.'
      setMessages((m) => [...m, { role: 'assistant', content: `⚠️ ${errMsg}` }])
    } finally {
      setLoading(false)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const suggestions = [
    'How many rows are in each table?',
    'Show me the top 5 records',
    'What are the unique values in the first column?',
  ]

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Header */}
      <div className="px-6 py-4 border-b border-white/8 flex items-center gap-3"
        style={{ background: 'rgba(255,255,255,0.02)' }}>
        <Sparkles size={16} className="text-violet-400" />
        <div>
          <h2 className="text-sm font-semibold text-white">AI Data Analyst</h2>
          <p className="text-xs text-slate-500">Powered by Groq + LangChain</p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
        {messages.map((msg, i) => (
          <Message key={i} msg={msg} />
        ))}
        {loading && <TypingIndicator />}
        <div ref={bottomRef} />
      </div>

      {/* Suggestions */}
      {messages.length === 1 && (
        <div className="px-6 pb-3 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              onClick={() => { setInput(s); inputRef.current?.focus() }}
              className="text-xs px-3 py-1.5 rounded-full border border-white/10 text-slate-400
                hover:border-violet-500/50 hover:text-violet-300 transition-all duration-150"
              style={{ background: 'rgba(255,255,255,0.03)' }}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Input bar */}
      <div className="px-4 py-4 border-t border-white/8">
        <div className="flex items-end gap-3 rounded-2xl px-4 py-3"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              e.target.style.height = 'auto'
              e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
            }}
            onKeyDown={handleKeyDown}
            placeholder="Ask anything about your data…"
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-600
              resize-none focus:outline-none leading-relaxed"
            style={{ maxHeight: '120px' }}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || loading}
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0
              transition-all duration-200 disabled:opacity-30 disabled:cursor-not-allowed"
            style={{
              background: input.trim() && !loading
                ? 'linear-gradient(135deg, #7c3aed, #4f46e5)'
                : 'rgba(255,255,255,0.08)'
            }}
          >
            <Send size={15} className="text-white" />
          </button>
        </div>
        <p className="text-center text-xs text-slate-700 mt-2">Press Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  )
}