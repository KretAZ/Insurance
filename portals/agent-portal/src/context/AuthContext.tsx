import React, { createContext, useContext, useState, ReactNode } from 'react'

interface User {
  id: string
  name: string
  email: string
  role: string
  tenantId: string
}

interface AuthContextType {
  user: User | null
  token: string | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextType | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const stored = localStorage.getItem('agent_user')
    return stored ? JSON.parse(stored) : null
  })
  const [token, setToken] = useState<string | null>(
    () => localStorage.getItem('agent_token')
  )

  async function login(email: string, password: string) {
    // In production: call /api/v1/auth/login
    // Demo: accept any credentials
    const demoUser: User = {
      id: '11111111-1111-1111-1111-111111111111',
      name: email.split('@')[0],
      email,
      role: 'agent',
      tenantId: '00000000-0000-0000-0000-000000000001',
    }
    const demoToken = 'demo-jwt-token'
    setUser(demoUser)
    setToken(demoToken)
    localStorage.setItem('agent_user',  JSON.stringify(demoUser))
    localStorage.setItem('agent_token', demoToken)
  }

  function logout() {
    setUser(null)
    setToken(null)
    localStorage.removeItem('agent_user')
    localStorage.removeItem('agent_token')
  }

  return (
    <AuthContext.Provider value={{ user, token, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
