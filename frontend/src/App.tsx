import { useState, useEffect } from 'react'
import { Button } from "@/components/ui/button"

function App() {
  const [count, setCount] = useState(0)
  const [backendStatus, setBackendStatus] = useState<'checking' | 'connected' | 'offline'>('checking')
  const [backendUrl, setBackendUrl] = useState('')

  useEffect(() => {
    // Determine backend URL from env
    const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1'
    setBackendUrl(apiBaseUrl)

    // Check health endpoint: /health is at the root of the server
    const checkHealth = async () => {
      try {
        const host = new URL(apiBaseUrl).origin
        const response = await fetch(`${host}/health`)
        if (response.ok) {
          const data = await response.json()
          if (data.status === 'ok') {
            setBackendStatus('connected')
            return
          }
        }
        setBackendStatus('offline')
      } catch {
        setBackendStatus('offline')
      }
    }

    checkHealth()
  }, [])

  return (
    <div className="dark min-h-screen bg-neutral-950 text-neutral-100 flex flex-col font-sans selection:bg-neutral-800 selection:text-white">
      {/* Header */}
      <header className="border-b border-neutral-850 bg-neutral-900/50 backdrop-blur-md sticky top-0 z-50 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-tr from-violet-600 to-indigo-650 p-2 rounded-lg text-white shadow-lg shadow-indigo-500/20">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white to-neutral-400 bg-clip-text text-transparent">
              StudySphere AI
            </h1>
            <p className="text-xs text-neutral-400">Biological Science Stream</p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-neutral-800 border border-neutral-700 text-neutral-300">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-violet-500"></span>
            </span>
            Phase 0 Setup Complete
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-6 md:p-8 space-y-8">
        
        {/* Connection Checker Panel */}
        <section className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 h-40 w-40 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute bottom-0 left-0 h-40 w-40 bg-violet-500/10 rounded-full blur-3xl pointer-events-none"></div>

          <h2 className="text-lg font-semibold mb-4 text-white flex items-center gap-2">
            <svg className="w-5 h-5 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            Phase 0 Setup Status
          </h2>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* Backend Status */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-4 flex flex-col justify-between">
              <div>
                <span className="text-xs uppercase tracking-wider text-neutral-500 font-bold">FastAPI Backend</span>
                <p className="text-sm text-neutral-400 font-mono mt-1 break-all">{backendUrl}/../health</p>
              </div>
              <div className="mt-4 flex items-center justify-between">
                {backendStatus === 'checking' && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-yellow-500 bg-yellow-500/10 border border-yellow-500/20 px-2 py-0.5 rounded">
                    Checking...
                  </span>
                )}
                {backendStatus === 'connected' && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 px-2 py-0.5 rounded">
                    Connected
                  </span>
                )}
                {backendStatus === 'offline' && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded">
                    Offline
                  </span>
                )}
                <Button 
                  variant="outline" 
                  size="xs" 
                  onClick={async () => {
                    setBackendStatus('checking')
                    try {
                      const host = new URL(backendUrl).origin
                      const res = await fetch(`${host}/health`)
                      if (res.ok) {
                        const data = await res.json()
                        if (data.status === 'ok') {
                          setBackendStatus('connected')
                          return
                        }
                      }
                      setBackendStatus('offline')
                    } catch {
                      setBackendStatus('offline')
                    }
                  }}
                >
                  Retry
                </Button>
              </div>
            </div>

            {/* Frontend Status */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-4 flex flex-col justify-between">
              <div>
                <span className="text-xs uppercase tracking-wider text-neutral-500 font-bold">Vite Frontend</span>
                <p className="text-sm text-neutral-400 font-mono mt-1">http://localhost:5173</p>
              </div>
              <div className="mt-4">
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 px-2 py-0.5 rounded">
                  Running (Active)
                </span>
              </div>
            </div>

            {/* Database Service Status */}
            <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-4 flex flex-col justify-between">
              <div>
                <span className="text-xs uppercase tracking-wider text-neutral-500 font-bold">Compose Database</span>
                <p className="text-sm text-neutral-400 font-mono mt-1">db:5432 (Postgres 15)</p>
              </div>
              <div className="mt-4">
                <span className="inline-flex items-center gap-1.5 text-xs text-blue-400 bg-blue-400/10 border border-blue-400/20 px-2 py-0.5 rounded">
                  Configured
                </span>
              </div>
            </div>

          </div>
        </section>

        {/* Biological Science Stream Taxonomy Section */}
        <section className="space-y-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">Biological Science Stream</h2>
            <p className="text-neutral-400 text-sm">Release 1 syllabus scope. Topics are structured dynamically as seed data.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* Biology Subject */}
            <div className="bg-neutral-900/40 border border-neutral-800 hover:border-neutral-700/80 transition-all rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                  Biology
                </h3>
                <span className="text-[10px] text-neutral-500 font-mono">SUBJECT_01</span>
              </div>
              <p className="text-neutral-400 text-xs">Core biology concepts, physiology, botany, and cellular architecture.</p>
              <ul className="text-xs space-y-1.5 text-neutral-300">
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Cell Biology & Biochemistry
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Plant Form & Function
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Genetics & Molecular Biology
                </li>
              </ul>
            </div>

            {/* Chemistry Subject */}
            <div className="bg-neutral-900/40 border border-neutral-800 hover:border-neutral-700/80 transition-all rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                  Chemistry
                </h3>
                <span className="text-[10px] text-neutral-500 font-mono">SUBJECT_02</span>
              </div>
              <p className="text-neutral-400 text-xs">General chemistry, organic synthesis, physical chemistry, and chemical math.</p>
              <ul className="text-xs space-y-1.5 text-neutral-300">
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Atomic Structure & Bonding
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Chemical Kinetics & Equilibrium
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Organic Chemistry Synthesis
                </li>
              </ul>
            </div>

            {/* Physics Subject */}
            <div className="bg-neutral-900/40 border border-neutral-800 hover:border-neutral-700/80 transition-all rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
                  Physics
                </h3>
                <span className="text-[10px] text-neutral-500 font-mono">SUBJECT_03</span>
              </div>
              <p className="text-neutral-400 text-xs">Classical mechanics, electromagnetism, thermal physics, and modern physics.</p>
              <ul className="text-xs space-y-1.5 text-neutral-300">
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Mechanics & Gravitation
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Oscillations & Waves
                </li>
                <li className="flex items-center gap-2">
                  <svg className="w-3.5 h-3.5 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Electronics & Radiation
                </li>
              </ul>
            </div>

          </div>
        </section>

        {/* shadcn/ui Component Demonstration */}
        <section className="bg-neutral-900/60 border border-neutral-800 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-white">shadcn/ui Component Playroom</h2>
            <p className="text-neutral-400 text-xs mt-0.5">Rendered shadcn/ui button variants connected with the custom design system.</p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button variant="default">Default Button</Button>
            <Button variant="secondary">Secondary Button</Button>
            <Button variant="outline">Outline Button</Button>
            <Button variant="ghost">Ghost Button</Button>
            <Button variant="destructive">Destructive Button</Button>
            <Button variant="link">Link Button</Button>
          </div>

          <div className="pt-4 border-t border-neutral-800 flex items-center gap-4">
            <span className="text-sm text-neutral-400">Interactive Counter State:</span>
            <span className="font-mono text-xl font-bold bg-neutral-950 px-3 py-1 rounded border border-neutral-800 text-white">
              {count}
            </span>
            <Button variant="default" onClick={() => setCount(count + 1)}>
              Click to Increment
            </Button>
          </div>
        </section>

      </main>

      {/* Footer */}
      <footer className="border-t border-neutral-900 bg-neutral-950 px-6 py-6 text-center text-xs text-neutral-500 space-y-2">
        <p>StudySphere AI — Modular Monolith Architecture for V1</p>
        <p className="font-mono">FastAPI + React SPA + Postgres 15 via Docker Compose</p>
      </footer>
    </div>
  )
}

export default App
