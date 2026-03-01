/**
 * Agent Portal – główny komponent aplikacji
 * Umożliwia agentom sprzedaż i obsługę polis w imieniu klientów
 */
import React, { useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Dashboard from './pages/Dashboard'
import Products from './pages/Products'
import NewQuote from './pages/NewQuote'
import Policies from './pages/Policies'
import Claims from './pages/Claims'
import Customers from './pages/Customers'
import Login from './pages/Login'
import { AuthProvider, useAuth } from './context/AuthContext'

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, staleTime: 30_000 } }
})

const NAV_ITEMS = [
  { path: '/dashboard',  label: 'Dashboard',    icon: '📊' },
  { path: '/products',   label: 'Produkty',      icon: '📦' },
  { path: '/new-quote',  label: 'Nowa oferta',   icon: '➕' },
  { path: '/policies',   label: 'Polisy',         icon: '📋' },
  { path: '/claims',     label: 'Szkody',         icon: '🔔' },
  { path: '/customers',  label: 'Klienci',        icon: '👥' },
]

function Sidebar() {
  const location = useLocation()
  const { user, logout } = useAuth()
  return (
    <aside style={styles.sidebar}>
      <div style={styles.logo}>
        <span style={{ fontSize: 24 }}>🛡️</span>
        <span style={{ fontWeight: 700, fontSize: 18 }}>Agent Portal</span>
      </div>
      <nav style={{ flex: 1 }}>
        {NAV_ITEMS.map(item => (
          <Link
            key={item.path}
            to={item.path}
            style={{
              ...styles.navItem,
              ...(location.pathname.startsWith(item.path) ? styles.navItemActive : {}),
            }}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
      <div style={styles.userBox}>
        <div style={{ fontSize: 13, color: '#a0aec0' }}>Zalogowany jako</div>
        <div style={{ fontWeight: 600 }}>{user?.name || 'Agent'}</div>
        <button style={styles.logoutBtn} onClick={logout}>Wyloguj</button>
      </div>
    </aside>
  )
}

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div style={styles.layout}>
      <Sidebar />
      <main style={styles.main}>{children}</main>
    </div>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/*" element={
              <ProtectedRoute>
                <Layout>
                  <Routes>
                    <Route path="/dashboard" element={<Dashboard />} />
                    <Route path="/products"  element={<Products />} />
                    <Route path="/new-quote" element={<NewQuote />} />
                    <Route path="/policies"  element={<Policies />} />
                    <Route path="/claims"    element={<Claims />} />
                    <Route path="/customers" element={<Customers />} />
                  </Routes>
                </Layout>
              </ProtectedRoute>
            } />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}

const styles: Record<string, React.CSSProperties> = {
  layout: { display: 'flex', minHeight: '100vh' },
  sidebar: {
    width: 240, background: '#1a365d', color: '#e2e8f0',
    display: 'flex', flexDirection: 'column', padding: '0 0 16px',
    position: 'sticky', top: 0, height: '100vh',
  },
  logo: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '20px 20px', borderBottom: '1px solid #2d4a7a', marginBottom: 8,
  },
  navItem: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '12px 20px', textDecoration: 'none', color: '#a0aec0',
    fontSize: 14, transition: 'all 0.15s',
  },
  navItemActive: { background: '#2d4a7a', color: '#ffffff', borderRight: '3px solid #63b3ed' },
  userBox: { padding: '16px 20px', borderTop: '1px solid #2d4a7a', fontSize: 14 },
  logoutBtn: {
    marginTop: 8, width: '100%', padding: '6px 0',
    background: 'transparent', border: '1px solid #4a5568',
    color: '#a0aec0', borderRadius: 6, cursor: 'pointer', fontSize: 13,
  },
  main: { flex: 1, padding: 32, overflowY: 'auto' },
}
