/**
 * Customer Portal – Samoobsługa klienta
 * Klient widzi swoje polisy, szkody, może zlecać zmiany i zgłaszać szkody.
 *
 * User Story:
 * "Jako klient chcę zalogować się, zobaczyć polisy, zgłosić szkodę
 *  i śledzić jej status – bez dzwonienia na infolinię."
 */
import React, { useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const queryClient = new QueryClient()

// ─── API Client ───────────────────────────────────────────────────────────────
const API = import.meta.env.VITE_API_URL || 'http://localhost:8000'
async function apiFetch(path: string, options?: RequestInit) {
  const user = JSON.parse(localStorage.getItem('customer') || '{}')
  const res = await fetch(`${API}/api/v1${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-Id': user.tenantId || '00000000-0000-0000-0000-000000000001',
      'X-Customer-Id': user.id || '',
      ...options?.headers,
    },
  })
  return res.json()
}

// ─── Auth ────────────────────────────────────────────────────────────────────
function useCustomer() {
  const [customer, setCustomer] = useState(() => {
    const stored = localStorage.getItem('customer')
    return stored ? JSON.parse(stored) : null
  })
  const login = (email: string) => {
    const c = { id: '22222222-2222-2222-2222-222222222222', email, name: email.split('@')[0], tenantId: '00000000-0000-0000-0000-000000000001' }
    setCustomer(c)
    localStorage.setItem('customer', JSON.stringify(c))
  }
  const logout = () => { setCustomer(null); localStorage.removeItem('customer') }
  return { customer, login, logout }
}

// ─── Pages ────────────────────────────────────────────────────────────────────

function LoginPage({ onLogin }: { onLogin: (e: string) => void }) {
  const [email, setEmail] = useState('jan.kowalski@example.pl')
  const [pass, setPass]   = useState('demo')
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg,#1a365d,#2d6a9f)' }}>
      <div style={{ background: '#fff', borderRadius: 16, padding: 48, width: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ fontSize: 52 }}>🛡️</div>
          <h1 style={{ fontSize: 26, fontWeight: 800, color: '#1a365d', marginTop: 8 }}>Moje Ubezpieczenia</h1>
          <p style={{ color: '#718096', marginTop: 4 }}>Portal samoobsługowy klienta</p>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#4a5568', display: 'block', marginBottom: 6 }}>Email</label>
          <input value={email} onChange={e => setEmail(e.target.value)} type="email"
            style={{ width: '100%', padding: '12px 16px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 }} />
        </div>
        <div style={{ marginBottom: 24 }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#4a5568', display: 'block', marginBottom: 6 }}>Hasło</label>
          <input value={pass} onChange={e => setPass(e.target.value)} type="password"
            style={{ width: '100%', padding: '12px 16px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 }} />
        </div>
        <button onClick={() => onLogin(email)}
          style={{ width: '100%', padding: 14, background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
          Zaloguj się
        </button>
        <p style={{ textAlign: 'center', fontSize: 12, color: '#a0aec0', marginTop: 16 }}>Demo – użyj dowolnych danych</p>
      </div>
    </div>
  )
}

function MyPolicies() {
  const [policies, setPolicies] = React.useState<any[]>([])
  const [loading, setLoading]   = React.useState(true)
  React.useEffect(() => {
    apiFetch('/policies').then(d => { setPolicies(d.items || []); setLoading(false) })
  }, [])

  if (loading) return <LoadingSpinner />
  return (
    <div>
      <h2 style={sh.title}>Moje polisy</h2>
      {policies.length === 0 && <EmptyState icon="📋" text="Nie masz jeszcze żadnych polis." />}
      <div style={{ display: 'grid', gap: 16 }}>
        {policies.map((p: any) => (
          <PolicyCard key={p.id} policy={p} />
        ))}
      </div>
    </div>
  )
}

function PolicyCard({ policy }: { policy: any }) {
  const [expanded, setExpanded] = useState(false)
  const statusColor = { active: '#38a169', quote: '#3182ce', expired: '#718096', cancelled: '#e53e3e' }[policy.status] || '#718096'
  return (
    <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
      <div style={{ padding: 24, cursor: 'pointer' }} onClick={() => setExpanded(!expanded)}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{policy.product_name}</div>
            <div style={{ color: '#718096', fontSize: 13, marginTop: 2 }}>Nr polisy: {policy.policy_number}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span style={{ background: statusColor, color: '#fff', padding: '4px 12px', borderRadius: 20, fontSize: 12 }}>{policy.status}</span>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#1a365d', marginTop: 8 }}>{policy.gross_premium} PLN/rok</div>
          </div>
        </div>
      </div>
      {expanded && (
        <div style={{ background: '#f7fafc', padding: '0 24px 24px', borderTop: '1px solid #e2e8f0' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginTop: 16 }}>
            <InfoItem label="Suma ubezpieczenia" value={`${(policy.sum_insured || 0).toLocaleString()} PLN`} />
            <InfoItem label="Ważna od" value={policy.start_date || '–'} />
            <InfoItem label="Ważna do" value={policy.end_date || '–'} />
            <InfoItem label="Składka netto" value={`${policy.net_premium || 0} PLN`} />
            <InfoItem label="Rata" value={`${policy.installment || 0} PLN`} />
            <InfoItem label="Płatność" value={policy.payment_freq || '–'} />
          </div>
          <div style={{ marginTop: 16, display: 'flex', gap: 10 }}>
            <ActionBtn label="📄 Pobierz polisę" />
            <ActionBtn label="📋 OWU" />
            <ActionBtn label="✏️ Zmiana w polisie" />
          </div>
        </div>
      )}
    </div>
  )
}

function MyClaims() {
  const [claims, setClaims]   = React.useState<any[]>([])
  const [loading, setLoading] = React.useState(true)
  const [showForm, setForm]   = React.useState(false)
  React.useEffect(() => {
    apiFetch('/claims').then(d => { setClaims(d.items || []); setLoading(false) })
  }, [])

  if (loading) return <LoadingSpinner />
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={sh.title}>Moje szkody</h2>
        <button onClick={() => setForm(!showForm)}
          style={{ padding: '10px 20px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
          + Zgłoś szkodę
        </button>
      </div>
      {showForm && <ClaimForm onClose={() => setForm(false)} />}
      {claims.length === 0 && !showForm && <EmptyState icon="🔔" text="Nie masz żadnych aktywnych szkód." />}
      <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
        {claims.map((c: any) => <ClaimRow key={c.id} claim={c} />)}
      </div>
    </div>
  )
}

function ClaimForm({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ claim_type: 'auto', loss_date: '', description: '', policy_number: '' })
  const [submitted, setSubmitted] = useState(false)

  const submit = async () => {
    await apiFetch('/claims', {
      method: 'POST',
      body: JSON.stringify({
        policy_id: '00000000-0000-0000-0000-000000000099',
        policy_number: form.policy_number || 'POL-DEMO-99999',
        product_code: form.claim_type,
        claim_type: form.claim_type,
        loss_date: form.loss_date,
        description: form.description,
      }),
    })
    setSubmitted(true)
  }

  if (submitted) return (
    <div style={{ background: '#f0fff4', border: '1px solid #c6f6d5', borderRadius: 12, padding: 24, marginBottom: 20, textAlign: 'center' }}>
      <div style={{ fontSize: 40 }}>✅</div>
      <h3 style={{ color: '#276749', marginTop: 8 }}>Szkoda zarejestrowana!</h3>
      <p style={{ color: '#48bb78', fontSize: 14 }}>Otrzymasz potwierdzenie na email. Status możesz śledzić w tym portalu.</p>
      <button onClick={onClose} style={{ marginTop: 16, padding: '8px 20px', background: '#276749', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' }}>OK</button>
    </div>
  )

  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 24, marginBottom: 20 }}>
      <h3 style={{ marginBottom: 16 }}>Zgłoszenie szkody</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Typ szkody</label>
          <select style={sh.input} value={form.claim_type} onChange={e => setForm(p => ({ ...p, claim_type: e.target.value }))}>
            <option value="auto">Komunikacyjna</option>
            <option value="property">Majątkowa</option>
            <option value="health">Zdrowotna</option>
            <option value="travel">Turystyczna</option>
          </select>
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Data zdarzenia</label>
          <input type="date" style={sh.input} value={form.loss_date} onChange={e => setForm(p => ({ ...p, loss_date: e.target.value }))} />
        </div>
        <div style={{ gridColumn: '1/-1' }}>
          <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 4 }}>Opis zdarzenia</label>
          <textarea style={{ ...sh.input, height: 80, resize: 'vertical' }} value={form.description}
            onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
            placeholder="Opisz okoliczności zdarzenia..." />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button onClick={submit} style={{ padding: '10px 24px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
          Zgłoś szkodę
        </button>
        <button onClick={onClose} style={{ padding: '10px 24px', background: '#edf2f7', color: '#4a5568', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
          Anuluj
        </button>
      </div>
    </div>
  )
}

function ClaimRow({ claim }: { claim: any }) {
  const statusColor: Record<string, string> = {
    registered: '#3182ce', in_review: '#ed8936', accepted: '#38a169', rejected: '#e53e3e', paid: '#805ad5', closed: '#718096'
  }
  const statusLabel: Record<string, string> = {
    registered: 'Zarejestrowana', in_review: 'W weryfikacji', documents_required: 'Brak dokumentów',
    accepted: 'Zaakceptowana', rejected: 'Odrzucona', paid: 'Wypłacona', closed: 'Zamknięta'
  }
  return (
    <div style={{ background: '#fff', borderRadius: 10, padding: 20, boxShadow: '0 1px 6px rgba(0,0,0,0.05)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        <div style={{ fontWeight: 600 }}>{claim.claim_number}</div>
        <div style={{ fontSize: 13, color: '#718096' }}>{claim.claim_type} · {claim.loss_date}</div>
        {claim.approved_amount && <div style={{ fontSize: 13, color: '#38a169', marginTop: 4 }}>Zatwierdzono: {claim.approved_amount} PLN</div>}
      </div>
      <span style={{ background: statusColor[claim.status] || '#718096', color: '#fff', padding: '4px 14px', borderRadius: 20, fontSize: 12 }}>
        {statusLabel[claim.status] || claim.status}
      </span>
    </div>
  )
}

function AIChat() {
  const [messages, setMessages] = useState<{ role: string; content: string }[]>([
    { role: 'assistant', content: 'Dzień dobry! Jestem wirtualnym asystentem. W czym mogę Ci pomóc? Możesz zapytać o swoje polisy, szkody lub produkty ubezpieczeniowe.' }
  ])
  const [input, setInput]   = useState('')
  const [loading, setLoading] = useState(false)

  const send = async () => {
    if (!input.trim() || loading) return
    const userMsg = { role: 'user', content: input }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setLoading(true)
    const res = await apiFetch('/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message: input, session_id: 'customer-session' }),
    })
    setMessages(prev => [...prev, { role: 'assistant', content: res.response || 'Przepraszam, wystąpił błąd.' }])
    setLoading(false)
  }

  return (
    <div>
      <h2 style={sh.title}>Wirtualny asystent</h2>
      <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <div style={{ height: 400, overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {messages.map((m, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '75%', padding: '12px 16px', borderRadius: 12,
                background: m.role === 'user' ? '#1a365d' : '#f0f4f8',
                color: m.role === 'user' ? '#fff' : '#2d3748', fontSize: 14, lineHeight: 1.5
              }}>
                {m.content}
              </div>
            </div>
          ))}
          {loading && <div style={{ color: '#a0aec0', fontSize: 13 }}>Asystent pisze...</div>}
        </div>
        <div style={{ borderTop: '1px solid #e2e8f0', padding: 16, display: 'flex', gap: 10 }}>
          <input
            style={{ flex: 1, padding: '12px 16px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 }}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && send()}
            placeholder="Napisz wiadomość..."
          />
          <button onClick={send} disabled={loading}
            style={{ padding: '12px 24px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
            Wyślij
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Shared Components ────────────────────────────────────────────────────────

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: '#a0aec0', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontWeight: 600, fontSize: 14, marginTop: 2 }}>{value}</div>
    </div>
  )
}

function ActionBtn({ label }: { label: string }) {
  return (
    <button style={{ padding: '8px 16px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 13, cursor: 'pointer', color: '#4a5568' }}>
      {label}
    </button>
  )
}

function EmptyState({ icon, text }: { icon: string; text: string }) {
  return (
    <div style={{ textAlign: 'center', padding: 64, color: '#a0aec0' }}>
      <div style={{ fontSize: 48 }}>{icon}</div>
      <p style={{ marginTop: 12, fontSize: 15 }}>{text}</p>
    </div>
  )
}

function LoadingSpinner() {
  return <div style={{ textAlign: 'center', padding: 48, color: '#718096' }}>Ładowanie...</div>
}

// ─── Navigation & Layout ──────────────────────────────────────────────────────

const NAV = [
  { path: '/policies', label: 'Moje polisy', icon: '📋' },
  { path: '/claims',   label: 'Szkody',       icon: '🔔' },
  { path: '/chat',     label: 'Asystent AI',  icon: '💬' },
]

function CustomerLayout({ children, name, onLogout }: { children: React.ReactNode; name: string; onLogout: () => void }) {
  const location = useLocation()
  return (
    <div style={{ minHeight: '100vh', background: '#f0f4f8' }}>
      <header style={{ background: '#1a365d', color: '#fff', padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 64 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 28 }}>🛡️</span>
          <span style={{ fontWeight: 700, fontSize: 18 }}>Moje Ubezpieczenia</span>
        </div>
        <nav style={{ display: 'flex', gap: 8 }}>
          {NAV.map(n => (
            <Link key={n.path} to={n.path} style={{
              padding: '8px 16px', borderRadius: 8, textDecoration: 'none', fontSize: 14,
              background: location.pathname === n.path ? '#2d4a7a' : 'transparent',
              color: '#fff',
            }}>
              {n.icon} {n.label}
            </Link>
          ))}
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}>
          <span>👤 {name}</span>
          <button onClick={onLogout} style={{ padding: '6px 14px', background: 'transparent', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', borderRadius: 6, cursor: 'pointer', fontSize: 13 }}>
            Wyloguj
          </button>
        </div>
      </header>
      <main style={{ maxWidth: 900, margin: '0 auto', padding: 32 }}>{children}</main>
    </div>
  )
}

// ─── App Root ─────────────────────────────────────────────────────────────────

export default function App() {
  const { customer, login, logout } = useCustomer()

  if (!customer) return <LoginPage onLogin={login} />

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <CustomerLayout name={customer.name} onLogout={logout}>
          <Routes>
            <Route path="/"         element={<Navigate to="/policies" replace />} />
            <Route path="/policies" element={<MyPolicies />} />
            <Route path="/claims"   element={<MyClaims />} />
            <Route path="/chat"     element={<AIChat />} />
          </Routes>
        </CustomerLayout>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

const sh: Record<string, React.CSSProperties> = {
  title: { fontSize: 24, fontWeight: 700, marginBottom: 20, color: '#1a365d' },
  input: { width: '100%', padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 },
}
