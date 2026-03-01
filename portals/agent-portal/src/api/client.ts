import axios from 'axios'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

export const api = axios.create({
  baseURL: `${API_BASE}/api/v1`,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use(config => {
  const token    = localStorage.getItem('agent_token')
  const userRaw  = localStorage.getItem('agent_user')
  const user     = userRaw ? JSON.parse(userRaw) : null
  if (token) config.headers.Authorization = `Bearer ${token}`
  if (user?.tenantId) config.headers['X-Tenant-Id'] = user.tenantId
  return config
})

// ─── Products ─────────────────────────────────────────────────────────────────
export const getProducts = (params?: Record<string, unknown>) =>
  api.get('/products', { params }).then(r => r.data)

export const getProduct = (id: string) =>
  api.get(`/products/${id}`).then(r => r.data)

export const createProduct = (data: unknown) =>
  api.post('/products', data).then(r => r.data)

// ─── Tariffs ──────────────────────────────────────────────────────────────────
export const calculatePremium = (data: unknown) =>
  api.post('/tariffs/calculate', data).then(r => r.data)

// ─── Policies ─────────────────────────────────────────────────────────────────
export const getPolicies = (params?: Record<string, unknown>) =>
  api.get('/policies', { params }).then(r => r.data)

export const getPolicy = (id: string) =>
  api.get(`/policies/${id}`).then(r => r.data)

export const createPolicy = (data: unknown) =>
  api.post('/policies', data).then(r => r.data)

export const bindPolicy = (id: string) =>
  api.post(`/policies/${id}/bind`).then(r => r.data)

// ─── Claims ───────────────────────────────────────────────────────────────────
export const getClaims = (params?: Record<string, unknown>) =>
  api.get('/claims', { params }).then(r => r.data)

export const getClaim = (id: string) =>
  api.get(`/claims/${id}`).then(r => r.data)

// ─── AI ───────────────────────────────────────────────────────────────────────
export const getRecommendations = (data: unknown) =>
  api.post('/ai/recommendations', data).then(r => r.data)
