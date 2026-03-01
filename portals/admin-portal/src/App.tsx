/**
 * Admin Portal – Platforma administracyjna / Product Factory UI
 * Konfiguracja produktów, taryf, kanałów i parametrów platformy.
 * Umożliwia zmianę stawek w minutach bez angażowania IT.
 */
import React, { useState, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import axios from 'axios'

const queryClient = new QueryClient()
const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'
const api = axios.create({ baseURL: `${API_BASE}/api/v1`, headers: { 'Content-Type': 'application/json', 'X-Tenant-Id': '00000000-0000-0000-0000-000000000001' } })

// ─── Product Factory Management ───────────────────────────────────────────────

function ProductFactory() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['admin-products'], queryFn: () => api.get('/products').then(r => r.data) })
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ code: '', name: '', product_line: 'property', description: '', min_sum: '', max_sum: '' })

  const createMut = useMutation({
    mutationFn: (data: unknown) => api.post('/products', data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-products'] }); setShowCreate(false) },
  })

  const activateMut = useMutation({
    mutationFn: (id: string) => api.post(`/products/${id}/activate`).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-products'] }),
  })

  const statusColor: Record<string, string> = { active: '#38a169', draft: '#ed8936', deprecated: '#718096', withdrawn: '#e53e3e' }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>Product Factory</h1>
        <button onClick={() => setShowCreate(!showCreate)}
          style={{ padding: '10px 20px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
          + Nowy produkt
        </button>
      </div>

      {showCreate && (
        <div style={{ background: '#fff', borderRadius: 12, padding: 28, boxShadow: '0 2px 12px rgba(0,0,0,0.08)', marginBottom: 24, border: '2px solid #bee3f8' }}>
          <h3 style={{ marginBottom: 16, color: '#1a365d' }}>Konfiguracja nowego produktu</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {[{ key: 'code', label: 'Kod produktu' }, { key: 'name', label: 'Nazwa produktu' }].map(f => (
              <div key={f.key}>
                <label style={sl.label}>{f.label}</label>
                <input style={sl.input} value={(form as any)[f.key]} onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} />
              </div>
            ))}
            <div>
              <label style={sl.label}>Linia produktowa</label>
              <select style={sl.input} value={form.product_line} onChange={e => setForm(p => ({ ...p, product_line: e.target.value }))}>
                {['property', 'life', 'health', 'auto', 'liability', 'travel', 'group'].map(l => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={sl.label}>Minimalna suma ub. (PLN)</label>
              <input type="number" style={sl.input} value={form.min_sum} onChange={e => setForm(p => ({ ...p, min_sum: e.target.value }))} />
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            <label style={sl.label}>Opis produktu</label>
            <textarea style={{ ...sl.input, height: 80 }} value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button
              onClick={() => createMut.mutate({ ...form, min_sum: Number(form.min_sum) || undefined, sales_channels: ['agent', 'direct'] })}
              disabled={createMut.isPending}
              style={{ padding: '10px 24px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
              {createMut.isPending ? 'Tworzenie...' : 'Utwórz produkt'}
            </button>
            <button onClick={() => setShowCreate(false)} style={{ padding: '10px 24px', background: '#edf2f7', color: '#4a5568', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
              Anuluj
            </button>
          </div>
        </div>
      )}

      {isLoading && <p style={{ color: '#718096' }}>Ładowanie produktów...</p>}
      <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f7fafc' }}>
              {['Kod', 'Nazwa', 'Linia', 'Wersja', 'OWU', 'Status', 'Akcje'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#4a5568' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.items || []).map((p: any) => (
              <tr key={p.id} style={{ borderBottom: '1px solid #f0f4f8' }}>
                <td style={{ padding: '12px 16px', fontWeight: 700, fontFamily: 'monospace', color: '#4a5568' }}>{p.code}</td>
                <td style={{ padding: '12px 16px', fontWeight: 600 }}>{p.name}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{p.product_line}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>v{p.version}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{p.owu_version || '–'}</td>
                <td style={{ padding: '12px 16px' }}>
                  <span style={{ background: statusColor[p.status] || '#718096', color: '#fff', padding: '3px 10px', borderRadius: 20, fontSize: 11 }}>{p.status}</span>
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {p.status === 'draft' && (
                      <button onClick={() => activateMut.mutate(p.id)}
                        style={{ fontSize: 12, padding: '4px 10px', background: '#38a169', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
                        Aktywuj
                      </button>
                    )}
                    <button style={{ fontSize: 12, padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', background: '#fff' }}>Edytuj</button>
                    <button style={{ fontSize: 12, padding: '4px 10px', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', background: '#fff' }}>Klonuj</button>
                  </div>
                </td>
              </tr>
            ))}
            {!isLoading && (data?.items || []).length === 0 && (
              <tr><td colSpan={7} style={{ padding: 40, textAlign: 'center', color: '#a0aec0' }}>Brak produktów. Utwórz pierwszy produkt.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── Tariff Management ────────────────────────────────────────────────────────

function TariffManager() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['admin-tariffs'], queryFn: () => api.get('/tariffs').then(r => r.data) })
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ product_code: '', name: '', valid_from: '', base_rate: '', algorithm: 'table' })

  const createMut = useMutation({
    mutationFn: (data: unknown) => api.post('/tariffs', data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-tariffs'] }); setShowCreate(false) },
  })

  const activateMut = useMutation({
    mutationFn: (id: string) => api.put(`/tariffs/${id}/activate`).then(r => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-tariffs'] }),
  })

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Zarządzanie taryfami</h1>
          <p style={{ color: '#718096', fontSize: 14 }}>Zmieniaj stawki bez angażowania IT – wdrożenie w minutach</p>
        </div>
        <button onClick={() => setShowCreate(!showCreate)}
          style={{ padding: '10px 20px', background: '#c05621', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
          + Nowa taryfa
        </button>
      </div>

      {showCreate && (
        <div style={{ background: '#fff', borderRadius: 12, padding: 28, boxShadow: '0 2px 12px rgba(0,0,0,0.08)', marginBottom: 24, border: '2px solid #fed7aa' }}>
          <h3 style={{ marginBottom: 16, color: '#c05621' }}>Nowa wersja taryfy</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
            <div>
              <label style={sl.label}>Kod produktu</label>
              <input style={sl.input} value={form.product_code} onChange={e => setForm(p => ({ ...p, product_code: e.target.value }))} placeholder="np. HEALTH-PLUS" />
            </div>
            <div>
              <label style={sl.label}>Nazwa taryfy</label>
              <input style={sl.input} value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} />
            </div>
            <div>
              <label style={sl.label}>Stawka bazowa (‰)</label>
              <input type="number" style={sl.input} value={form.base_rate} step="0.01" onChange={e => setForm(p => ({ ...p, base_rate: e.target.value }))} placeholder="np. 2.5" />
            </div>
            <div>
              <label style={sl.label}>Ważna od</label>
              <input type="date" style={sl.input} value={form.valid_from} onChange={e => setForm(p => ({ ...p, valid_from: e.target.value }))} />
            </div>
          </div>
          <div style={{ marginTop: 16, padding: 16, background: '#fffaf0', borderRadius: 8, fontSize: 13, color: '#744210' }}>
            💡 Stawka bazowa = X PLN składki na 1000 PLN sumy ubezpieczenia. Możesz dodać tabele wiekowe i modyfikatory ryzyka po utworzeniu taryfy.
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button
              onClick={() => createMut.mutate({ ...form, base_rate: Number(form.base_rate) })}
              disabled={createMut.isPending}
              style={{ padding: '10px 24px', background: '#c05621', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 600 }}>
              {createMut.isPending ? 'Tworzenie...' : 'Utwórz taryfę'}
            </button>
            <button onClick={() => setShowCreate(false)} style={{ padding: '10px 24px', background: '#edf2f7', color: '#4a5568', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
              Anuluj
            </button>
          </div>
        </div>
      )}

      <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f7fafc' }}>
              {['Produkt', 'Nazwa taryfy', 'Wersja', 'Stawka bazowa', 'Ważna od', 'Aktywna', 'Akcje'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#4a5568' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data || []).map((t: any) => (
              <tr key={t.id} style={{ borderBottom: '1px solid #f0f4f8', background: t.is_active ? '#f0fff4' : 'white' }}>
                <td style={{ padding: '12px 16px', fontWeight: 700, fontFamily: 'monospace', color: '#4a5568' }}>{t.product_code}</td>
                <td style={{ padding: '12px 16px' }}>{t.name}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>v{t.version}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{t.base_rate ? `${t.base_rate}‰` : '–'}</td>
                <td style={{ padding: '12px 16px', fontSize: 13 }}>{t.valid_from}</td>
                <td style={{ padding: '12px 16px' }}>
                  {t.is_active ? <span style={{ color: '#38a169', fontWeight: 700 }}>✓ Tak</span> : <span style={{ color: '#a0aec0' }}>Nie</span>}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  {!t.is_active && (
                    <button onClick={() => activateMut.mutate(t.id)}
                      style={{ fontSize: 12, padding: '4px 10px', background: '#38a169', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
                      Aktywuj
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {(data || []).length === 0 && (
              <tr><td colSpan={7} style={{ padding: 40, textAlign: 'center', color: '#a0aec0' }}>Brak taryf</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ─── System Overview ──────────────────────────────────────────────────────────

function SystemOverview() {
  const [health, setHealth] = useState<Record<string, string>>({})
  useEffect(() => {
    fetch(`${API_BASE}/health`).then(r => r.json()).then(d => setHealth(d.services || {}))
  }, [])
  const services = [
    { name: 'API Gateway',          key: 'gateway',      port: 8000 },
    { name: 'Product Factory',      key: 'products',     port: 8001 },
    { name: 'Tariff Engine',        key: 'tariffs',      port: 8002 },
    { name: 'Policy Service',       key: 'policies',     port: 8003 },
    { name: 'Claims Service',       key: 'claims',       port: 8004 },
    { name: 'Notification Service', key: 'notifications',port: 8005 },
    { name: 'AI Service',           key: 'ai',           port: 8006 },
  ]
  return (
    <div>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>Status systemu</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        {services.map(svc => {
          const status = health[svc.key]
          const color = status === 'ok' ? '#38a169' : status === 'degraded' ? '#ed8936' : status === 'unavailable' ? '#e53e3e' : '#a0aec0'
          return (
            <div key={svc.name} style={{ background: '#fff', borderRadius: 12, padding: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: `4px solid ${color}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{svc.name}</div>
                  <div style={{ fontSize: 12, color: '#718096', marginTop: 2 }}>:{svc.port}</div>
                </div>
                <span style={{ background: color, color: '#fff', padding: '3px 10px', borderRadius: 20, fontSize: 12 }}>
                  {status || 'checking...'}
                </span>
              </div>
            </div>
          )
        })}
      </div>
      <div style={{ marginTop: 24, background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>Komponenty platformy</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, fontSize: 14 }}>
          {[
            ['Baza danych', 'PostgreSQL 15 (multi-database)'],
            ['Cache', 'Redis 7'],
            ['Message Broker', 'RabbitMQ 3.12'],
            ['Architektura', 'Mikroserwisy (Docker)'],
            ['API Gateway', 'FastAPI + JWT Auth'],
            ['Frontend', 'React 18 + TypeScript'],
            ['AI Provider', 'Anthropic Claude / OpenAI'],
            ['Email', 'SMTP / MailHog (dev)'],
          ].map(([k, v]) => (
            <div key={k} style={{ padding: '10px 16px', background: '#f7fafc', borderRadius: 8 }}>
              <span style={{ fontWeight: 600 }}>{k}:</span> <span style={{ color: '#4a5568' }}>{v}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Navigation ───────────────────────────────────────────────────────────────

const NAV = [
  { path: '/products', label: '📦 Product Factory' },
  { path: '/tariffs',  label: '💰 Taryfy' },
  { path: '/system',   label: '⚙️ System' },
]

function AdminLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  return (
    <div style={{ minHeight: '100vh', background: '#f0f4f8' }}>
      <header style={{ background: '#2d3748', color: '#fff', padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 60 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 22 }}>⚙️</span>
          <span style={{ fontWeight: 700 }}>Admin Panel – Insurance Platform</span>
        </div>
        <nav style={{ display: 'flex', gap: 4 }}>
          {NAV.map(n => (
            <Link key={n.path} to={n.path}
              style={{ padding: '8px 16px', borderRadius: 6, textDecoration: 'none', fontSize: 14, color: '#fff', background: location.pathname === n.path ? '#4a5568' : 'transparent' }}>
              {n.label}
            </Link>
          ))}
        </nav>
        <span style={{ fontSize: 13, color: '#a0aec0' }}>Super Admin</span>
      </header>
      <main style={{ maxWidth: 1200, margin: '0 auto', padding: 32 }}>{children}</main>
    </div>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AdminLayout>
          <Routes>
            <Route path="/"         element={<Navigate to="/products" replace />} />
            <Route path="/products" element={<ProductFactory />} />
            <Route path="/tariffs"  element={<TariffManager />} />
            <Route path="/system"   element={<SystemOverview />} />
          </Routes>
        </AdminLayout>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

const sl: Record<string, React.CSSProperties> = {
  label: { display: 'block', fontSize: 13, fontWeight: 600, color: '#4a5568', marginBottom: 6 },
  input: { width: '100%', padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 },
}
