import React from 'react'

// Demo customers – in production: fetch from customer service
const DEMO_CUSTOMERS = [
  { id: '1', name: 'Jan Kowalski',    email: 'jan.kowalski@example.pl',    phone: '600-100-200', policies: 3, active_claims: 0 },
  { id: '2', name: 'Maria Nowak',     email: 'maria.nowak@example.pl',      phone: '700-200-300', policies: 1, active_claims: 1 },
  { id: '3', name: 'Piotr Wiśniewski',email: 'p.wisniewski@example.pl',     phone: '500-300-400', policies: 2, active_claims: 0 },
  { id: '4', name: 'Anna Zielińska',  email: 'anna.zielinska@example.pl',   phone: '601-400-500', policies: 1, active_claims: 0 },
]

export default function Customers() {
  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Klienci</h1>
      <p style={{ color: '#718096', marginBottom: 24 }}>Portfel klientów agenta</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 20 }}>
        {DEMO_CUSTOMERS.map(c => (
          <div key={c.id} style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#1a365d', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 700 }}>
                {c.name[0]}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{c.name}</div>
                <div style={{ fontSize: 13, color: '#718096' }}>{c.email}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 16, fontSize: 13 }}>
              <div style={{ flex: 1, textAlign: 'center', background: '#ebf8ff', borderRadius: 8, padding: '10px 0' }}>
                <div style={{ fontWeight: 700, fontSize: 20, color: '#2b6cb0' }}>{c.policies}</div>
                <div style={{ color: '#4299e1' }}>Polisy</div>
              </div>
              <div style={{ flex: 1, textAlign: 'center', background: c.active_claims > 0 ? '#fff5f5' : '#f0fff4', borderRadius: 8, padding: '10px 0' }}>
                <div style={{ fontWeight: 700, fontSize: 20, color: c.active_claims > 0 ? '#c53030' : '#276749' }}>{c.active_claims}</div>
                <div style={{ color: c.active_claims > 0 ? '#fc8181' : '#68d391' }}>Szkody</div>
              </div>
            </div>
            <div style={{ marginTop: 16, fontSize: 13, color: '#718096' }}>
              <span>📞 {c.phone}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
