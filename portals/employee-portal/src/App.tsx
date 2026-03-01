/**
 * Employee Portal – Portal pracownika
 * Pracownik przystępuje do ubezpieczenia grupowego, sprawdza zakres ochrony,
 * zgłasza szkody i zarządza danymi rodziny (uposażeni, osoby bliskie).
 */
import React, { useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const queryClient = new QueryClient()
const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'

async function apiFetch(path: string, opts?: RequestInit) {
  const res = await fetch(`${API}/api/v1${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': '00000000-0000-0000-0000-000000000001', ...opts?.headers },
  })
  return res.json()
}

const DEMO_EMPLOYEE = {
  name: 'Jan Kowalski', dept: 'IT', employer: 'ABC Corp Sp. z o.o.',
  policy: {
    number: 'GRP-2024-01234', product: 'Ubezpieczenie Grupowe Na Życie Premium',
    sum: 250000, health_included: true, start: '2024-01-01', end: '2024-12-31',
    covers: [
      { name: 'Śmierć ubezpieczonego',     sum: 250000, active: true },
      { name: 'Śmierć wskutek NW',         sum: 500000, active: true },
      { name: 'Trwały uszczerbek na zdrowiu', sum: 250000, active: true },
      { name: 'Pobyt w szpitalu',          daily: 100,  active: true },
      { name: 'Poważne zachorowanie',      sum: 50000,  active: true },
      { name: 'Opieka medyczna',           plan: 'Plus', active: true },
    ],
  },
  beneficiaries: [
    { name: 'Anna Kowalska', relation: 'Małżonek', share: 60 },
    { name: 'Tomasz Kowalski', relation: 'Dziecko', share: 40 },
  ],
}

function CoverageCard() {
  const p = DEMO_EMPLOYEE.policy
  return (
    <div>
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 20, color: '#2d3748' }}>Moja ochrona ubezpieczeniowa</h2>
      <div style={{ background: 'linear-gradient(135deg,#1a365d,#2d6a9f)', borderRadius: 16, padding: 28, color: '#fff', marginBottom: 24 }}>
        <div style={{ fontSize: 13, opacity: 0.7 }}>Polisa grupowa</div>
        <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{p.product}</div>
        <div style={{ display: 'flex', gap: 32, marginTop: 16, fontSize: 13 }}>
          <div><div style={{ opacity: 0.7 }}>Suma bazowa</div><div style={{ fontWeight: 700, fontSize: 18 }}>{p.sum.toLocaleString()} PLN</div></div>
          <div><div style={{ opacity: 0.7 }}>Nr polisy</div><div style={{ fontWeight: 700 }}>{p.number}</div></div>
          <div><div style={{ opacity: 0.7 }}>Ważna do</div><div style={{ fontWeight: 700 }}>{p.end}</div></div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
        {p.covers.map((c: any) => (
          <div key={c.name} style={{ background: '#fff', borderRadius: 10, padding: 16, boxShadow: '0 1px 6px rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</div>
              <div style={{ fontSize: 12, color: '#718096', marginTop: 2 }}>
                {c.sum ? `${c.sum.toLocaleString()} PLN` : c.daily ? `${c.daily} PLN/dzień` : c.plan}
              </div>
            </div>
            <span style={{ fontSize: 18 }}>{c.active ? '✅' : '❌'}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function BeneficiariesCard() {
  const [bens, setBens] = useState(DEMO_EMPLOYEE.beneficiaries)
  return (
    <div>
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 20 }}>Uposażeni</h2>
      <div style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', marginBottom: 20 }}>
        {bens.map((b, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 0', borderBottom: '1px solid #f0f4f8' }}>
            <div>
              <div style={{ fontWeight: 600 }}>{b.name}</div>
              <div style={{ fontSize: 13, color: '#718096' }}>{b.relation}</div>
            </div>
            <div style={{ fontWeight: 700, color: '#1a365d', fontSize: 18 }}>{b.share}%</div>
          </div>
        ))}
        <div style={{ paddingTop: 14, fontSize: 13, color: '#a0aec0' }}>
          Łączny udział: <b style={{ color: bens.reduce((s, b) => s + b.share, 0) === 100 ? '#38a169' : '#e53e3e' }}>{bens.reduce((s, b) => s + b.share, 0)}%</b>
        </div>
      </div>
      <button style={{ padding: '10px 20px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
        + Zmień uposażonych
      </button>
    </div>
  )
}

function ClaimForm() {
  const [form, setForm] = useState({ type: 'hospital', date: '', desc: '' })
  const [submitted, setSubmitted] = useState(false)

  if (submitted) return (
    <div style={{ background: '#f0fff4', borderRadius: 12, padding: 40, textAlign: 'center' }}>
      <div style={{ fontSize: 52 }}>✅</div>
      <h3 style={{ color: '#276749', marginTop: 12 }}>Szkoda zgłoszona</h3>
      <p style={{ color: '#48bb78' }}>Otrzymasz potwierdzenie na email. Możesz śledzić status w tym portalu.</p>
      <button onClick={() => setSubmitted(false)} style={{ marginTop: 16, padding: '10px 24px', background: '#276749', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' }}>OK</button>
    </div>
  )

  return (
    <div>
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 20 }}>Zgłoś szkodę / zdarzenie</h2>
      <div style={{ background: '#fff', borderRadius: 12, padding: 28, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        <div style={{ display: 'grid', gap: 16 }}>
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>Typ zdarzenia</label>
            <select style={s.input} value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}>
              <option value="hospital">Pobyt w szpitalu</option>
              <option value="accident">Wypadek / NW</option>
              <option value="illness">Poważne zachorowanie</option>
              <option value="death">Śmierć ubezpieczonego</option>
              <option value="disability">Trwały uszczerbek</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>Data zdarzenia</label>
            <input type="date" style={s.input} value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} />
          </div>
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>Opis</label>
            <textarea style={{ ...s.input, height: 90 }} value={form.desc} onChange={e => setForm(p => ({ ...p, desc: e.target.value }))}
              placeholder="Opisz zdarzenie..." />
          </div>
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>Dokumenty (opcjonalnie)</label>
            <input type="file" multiple accept=".pdf,.jpg,.png" style={{ fontSize: 13 }} />
          </div>
        </div>
        <button onClick={() => setSubmitted(true)}
          style={{ marginTop: 20, padding: '12px 32px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600, cursor: 'pointer' }}>
          Zgłoś zdarzenie
        </button>
      </div>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  input: { width: '100%', padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 },
}

const NAV_TABS = [
  { id: 'coverage',     label: '🛡️ Moja ochrona' },
  { id: 'beneficiaries',label: '👨‍👩‍👧 Uposażeni' },
  { id: 'claim',        label: '🔔 Zgłoś zdarzenie' },
]

export default function App() {
  const [tab, setTab] = useState('coverage')
  const [loggedIn, setLoggedIn] = useState(() => !!localStorage.getItem('employee'))

  if (!loggedIn) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#553c9a,#3182ce)' }}>
      <div style={{ background: '#fff', borderRadius: 16, padding: 48, width: 400, textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ fontSize: 52 }}>👤</div>
        <h1 style={{ fontSize: 24, fontWeight: 800, color: '#1a365d', marginTop: 8 }}>Portal Pracownika</h1>
        <p style={{ color: '#718096', marginBottom: 32 }}>Moje ubezpieczenie grupowe</p>
        <button onClick={() => { setLoggedIn(true); localStorage.setItem('employee', '1') }}
          style={{ width: '100%', padding: 14, background: '#553c9a', color: '#fff', border: 'none', borderRadius: 8, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
          Zaloguj się (Demo)
        </button>
      </div>
    </div>
  )

  return (
    <QueryClientProvider client={queryClient}>
      <div style={{ minHeight: '100vh', background: '#f0f4f8' }}>
        <header style={{ background: '#553c9a', color: '#fff', padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 60 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 22 }}>👤</span>
            <span style={{ fontWeight: 700 }}>Portal Pracownika</span>
          </div>
          <div style={{ fontSize: 14 }}>
            👤 {DEMO_EMPLOYEE.name} · {DEMO_EMPLOYEE.employer}
          </div>
          <button onClick={() => { setLoggedIn(false); localStorage.removeItem('employee') }}
            style={{ padding: '6px 14px', background: 'transparent', border: '1px solid rgba(255,255,255,0.4)', color: '#fff', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>
            Wyloguj
          </button>
        </header>
        <main style={{ maxWidth: 900, margin: '0 auto', padding: 32 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 28 }}>
            {NAV_TABS.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                style={{ padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: tab === t.id ? 700 : 400, background: tab === t.id ? '#553c9a' : '#fff', color: tab === t.id ? '#fff' : '#4a5568', boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }}>
                {t.label}
              </button>
            ))}
          </div>
          {tab === 'coverage'      && <CoverageCard />}
          {tab === 'beneficiaries' && <BeneficiariesCard />}
          {tab === 'claim'         && <ClaimForm />}
        </main>
      </div>
    </QueryClientProvider>
  )
}
