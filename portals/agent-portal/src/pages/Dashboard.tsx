import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { getPolicies, getClaims } from '../api/client'

function StatCard({ icon, label, value, color }: { icon: string; label: string; value: string | number; color: string }) {
  return (
    <div style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', borderLeft: `4px solid ${color}` }}>
      <div style={{ fontSize: 28 }}>{icon}</div>
      <div style={{ fontSize: 28, fontWeight: 700, color: '#2d3748', marginTop: 8 }}>{value}</div>
      <div style={{ fontSize: 13, color: '#718096', marginTop: 4 }}>{label}</div>
    </div>
  )
}

export default function Dashboard() {
  const { data: policies } = useQuery({ queryKey: ['policies'], queryFn: () => getPolicies() })
  const { data: claims }   = useQuery({ queryKey: ['claims'],   queryFn: () => getClaims() })

  const activePolicies = policies?.items?.filter((p: any) => p.status === 'active').length || 0
  const openClaims     = claims?.items?.filter((c: any) => !['closed', 'paid'].includes(c.status)).length || 0
  const totalPremium   = policies?.items?.reduce((s: number, p: any) => s + (p.gross_premium || 0), 0) || 0

  const recentPolicies = (policies?.items || []).slice(0, 5)
  const recentClaims   = (claims?.items  || []).slice(0, 5)

  const STATUS_COLOR: Record<string, string> = {
    active: '#38a169', quote: '#3182ce', cancelled: '#e53e3e',
    registered: '#ed8936', in_review: '#3182ce', accepted: '#38a169',
    paid: '#805ad5', closed: '#718096',
  }

  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Dashboard</h1>
      <p style={{ color: '#718096', marginBottom: 32 }}>Przegląd aktywności agenta</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 20, marginBottom: 36 }}>
        <StatCard icon="📋" label="Aktywne polisy"    value={activePolicies}             color="#3182ce" />
        <StatCard icon="💰" label="Składka (łącznie)" value={`${totalPremium.toFixed(0)} PLN`} color="#38a169" />
        <StatCard icon="🔔" label="Otwarte szkody"    value={openClaims}                 color="#ed8936" />
        <StatCard icon="📈" label="Polisy (łącznie)"  value={policies?.total || 0}        color="#805ad5" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        <div style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>Ostatnie polisy</h2>
          {recentPolicies.length === 0 && <p style={{ color: '#a0aec0', fontSize: 14 }}>Brak polis</p>}
          {recentPolicies.map((p: any) => (
            <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f0f4f8', fontSize: 14 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{p.policy_number}</div>
                <div style={{ color: '#718096', fontSize: 12 }}>{p.product_name}</div>
              </div>
              <span style={{ background: STATUS_COLOR[p.status] || '#718096', color: '#fff', padding: '2px 10px', borderRadius: 20, fontSize: 12, alignSelf: 'center' }}>
                {p.status}
              </span>
            </div>
          ))}
        </div>

        <div style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 16 }}>Ostatnie szkody</h2>
          {recentClaims.length === 0 && <p style={{ color: '#a0aec0', fontSize: 14 }}>Brak szkód</p>}
          {recentClaims.map((c: any) => (
            <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f0f4f8', fontSize: 14 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{c.claim_number}</div>
                <div style={{ color: '#718096', fontSize: 12 }}>{c.claim_type}</div>
              </div>
              <span style={{ background: STATUS_COLOR[c.status] || '#718096', color: '#fff', padding: '2px 10px', borderRadius: 20, fontSize: 12, alignSelf: 'center' }}>
                {c.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
