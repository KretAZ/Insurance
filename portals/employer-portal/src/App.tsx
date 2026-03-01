/**
 * Employer Portal – Portal pracodawcy (ubezpieczenia grupowe)
 * HR zarządza grupami pracowników, przystąpieniami i polisami grupowymi.
 */
import React, { useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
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

// Mock group data
const MOCK_GROUPS = [
  { id: 'g1', name: 'Pracownicy Główna Sp. z o.o.', employees: 150, active_policies: 148, product: 'Ubezpieczenie Grupowe Na Życie Premium', premium_total: 22200 },
  { id: 'g2', name: 'Pracownicy Oddział Warszawa',  employees: 45,  active_policies: 44,  product: 'Grupowe Zdrowie Plus',                  premium_total: 8800 },
]

function Header({ name, onLogout }: { name: string; onLogout: () => void }) {
  const location = useLocation()
  const nav = [
    { path: '/dashboard', label: '📊 Dashboard' },
    { path: '/groups',    label: '👥 Grupy' },
    { path: '/employees', label: '👤 Pracownicy' },
    { path: '/policies',  label: '📋 Polisy grupowe' },
    { path: '/reports',   label: '📈 Raporty' },
  ]
  return (
    <header style={{ background: '#276749', color: '#fff', padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 60 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 24 }}>🏢</span>
        <span style={{ fontWeight: 700 }}>Portal HR – Ubezpieczenia Grupowe</span>
      </div>
      <nav style={{ display: 'flex', gap: 4 }}>
        {nav.map(n => (
          <Link key={n.path} to={n.path}
            style={{ padding: '7px 14px', borderRadius: 6, textDecoration: 'none', fontSize: 13, color: '#fff', background: location.pathname === n.path ? '#1c4532' : 'transparent' }}>
            {n.label}
          </Link>
        ))}
      </nav>
      <div style={{ display: 'flex', gap: 12, fontSize: 13, alignItems: 'center' }}>
        <span>🏢 {name}</span>
        <button onClick={onLogout} style={{ padding: '5px 12px', background: 'transparent', border: '1px solid rgba(255,255,255,0.4)', color: '#fff', borderRadius: 6, cursor: 'pointer', fontSize: 12 }}>Wyloguj</button>
      </div>
    </header>
  )
}

function Dashboard() {
  const totalEmployees = MOCK_GROUPS.reduce((s, g) => s + g.employees, 0)
  const totalPolicies  = MOCK_GROUPS.reduce((s, g) => s + g.active_policies, 0)
  const totalPremium   = MOCK_GROUPS.reduce((s, g) => s + g.premium_total, 0)
  return (
    <div>
      <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 24 }}>Dashboard HR</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 20, marginBottom: 32 }}>
        {[
          { icon: '👥', label: 'Ubezpieczeni pracownicy', value: totalEmployees,              color: '#276749' },
          { icon: '📋', label: 'Aktywne polisy',          value: totalPolicies,               color: '#2b6cb0' },
          { icon: '💰', label: 'Składka miesięczna',      value: `${(totalPremium/12).toFixed(0)} PLN`, color: '#6b46c1' },
          { icon: '🏢', label: 'Grupy ubezpieczeniowe',   value: MOCK_GROUPS.length,           color: '#c05621' },
        ].map(s => (
          <div key={s.label} style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: `4px solid ${s.color}` }}>
            <div style={{ fontSize: 28 }}>{s.icon}</div>
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 8 }}>{s.value}</div>
            <div style={{ fontSize: 13, color: '#718096', marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>
      <div style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>Grupy ubezpieczeniowe</h2>
        {MOCK_GROUPS.map(g => (
          <div key={g.id} style={{ padding: '16px 0', borderBottom: '1px solid #f0f4f8', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 600 }}>{g.name}</div>
              <div style={{ fontSize: 13, color: '#718096' }}>{g.product}</div>
            </div>
            <div style={{ display: 'flex', gap: 32, fontSize: 14 }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 700 }}>{g.employees}</div>
                <div style={{ color: '#718096', fontSize: 12 }}>pracowników</div>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 700 }}>{g.active_policies}</div>
                <div style={{ color: '#718096', fontSize: 12 }}>polis</div>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 700, color: '#276749' }}>{g.premium_total.toLocaleString()} PLN/rok</div>
                <div style={{ color: '#718096', fontSize: 12 }}>składka</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Employees() {
  const MOCK_EMPLOYEES = [
    { id: 'e1', name: 'Jan Kowalski',    dept: 'IT',        status: 'active',  joined: '2023-01-15' },
    { id: 'e2', name: 'Maria Nowak',     dept: 'HR',        status: 'active',  joined: '2022-06-01' },
    { id: 'e3', name: 'Piotr Wiśniewski',dept: 'Finance',   status: 'pending', joined: '2024-03-01' },
    { id: 'e4', name: 'Anna Zielińska',  dept: 'Sales',     status: 'active',  joined: '2021-09-15' },
  ]
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 style={{ fontSize: 26, fontWeight: 700 }}>Pracownicy</h1>
        <button style={{ padding: '10px 20px', background: '#276749', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
          + Dodaj pracownika
        </button>
      </div>
      <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f7fafc' }}>
              {['Pracownik', 'Dział', 'Data dołączenia', 'Status ubezpieczenia', 'Akcje'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#4a5568' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MOCK_EMPLOYEES.map(e => (
              <tr key={e.id} style={{ borderBottom: '1px solid #f0f4f8' }}>
                <td style={{ padding: '12px 16px', fontWeight: 600 }}>{e.name}</td>
                <td style={{ padding: '12px 16px', fontSize: 13, color: '#718096' }}>{e.dept}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{e.joined}</td>
                <td style={{ padding: '12px 16px' }}>
                  <span style={{ background: e.status === 'active' ? '#f0fff4' : '#fffaf0', color: e.status === 'active' ? '#276749' : '#c05621', padding: '3px 10px', borderRadius: 20, fontSize: 12 }}>
                    {e.status === 'active' ? 'Ubezpieczony' : 'Oczekuje'}
                  </span>
                </td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>
                  <button style={{ fontSize: 12, padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', background: '#fff' }}>Szczegóły</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Reports() {
  return (
    <div>
      <h1 style={{ fontSize: 26, fontWeight: 700, marginBottom: 24 }}>Raporty HR</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
        {[
          { icon: '📊', title: 'Raport składek',         desc: 'Zestawienie składek wg działów i miesięcy', btn: 'Generuj' },
          { icon: '👥', title: 'Rejestr ubezpieczonych', desc: 'Lista pracowników z polisami grupowymi',     btn: 'Pobierz XLS' },
          { icon: '📋', title: 'Przystąpienia/rezygnacje', desc: 'Zmiany w grupie – miesiąc do miesiąca',   btn: 'Generuj' },
          { icon: '💸', title: 'Rozliczenie szkód',      desc: 'Szkody pracownicze i wypłaty',              btn: 'Pobierz PDF' },
          { icon: '🔔', title: 'Certyfikaty polis',      desc: 'Indywidualne zaświadczenia dla pracowników', btn: 'Generuj zbiorczo' },
          { icon: '📈', title: 'Analiza ryzyka grupy',   desc: 'AI: ocena ryzyka i rekomendacje zmian',     btn: 'Analizuj' },
        ].map(r => (
          <div key={r.title} style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>{r.icon}</div>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{r.title}</h3>
            <p style={{ fontSize: 13, color: '#718096', marginBottom: 16 }}>{r.desc}</p>
            <button style={{ padding: '8px 20px', background: '#276749', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, cursor: 'pointer' }}>{r.btn}</button>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(() => !!localStorage.getItem('employer'))
  const [employer, setEmployer] = useState(() => {
    const s = localStorage.getItem('employer'); return s ? JSON.parse(s) : null
  })

  if (!loggedIn) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#276749,#22543d)' }}>
        <div style={{ background: '#fff', borderRadius: 16, padding: 48, width: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.2)', textAlign: 'center' }}>
          <div style={{ fontSize: 52, marginBottom: 16 }}>🏢</div>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: '#276749' }}>Portal HR</h1>
          <p style={{ color: '#718096', marginBottom: 32 }}>Zarządzanie ubezpieczeniami grupowymi</p>
          <button
            onClick={() => {
              const e = { name: 'ABC Corp Sp. z o.o.', nip: '123-456-78-90' }
              setEmployer(e); setLoggedIn(true)
              localStorage.setItem('employer', JSON.stringify(e))
            }}
            style={{ width: '100%', padding: 14, background: '#276749', color: '#fff', border: 'none', borderRadius: 8, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
            Zaloguj się (Demo)
          </button>
        </div>
      </div>
    )
  }

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <div style={{ minHeight: '100vh', background: '#f0f4f8' }}>
          <Header name={employer?.name || 'Pracodawca'} onLogout={() => { setLoggedIn(false); localStorage.removeItem('employer') }} />
          <main style={{ maxWidth: 1100, margin: '0 auto', padding: 32 }}>
            <Routes>
              <Route path="/"          element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/groups"    element={<Dashboard />} />
              <Route path="/employees" element={<Employees />} />
              <Route path="/policies"  element={<Dashboard />} />
              <Route path="/reports"   element={<Reports />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
