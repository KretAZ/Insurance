import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getPolicies } from '../api/client'

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  quote:     { label: 'Oferta',    color: '#3182ce' },
  pending:   { label: 'Oczekuje',  color: '#ed8936' },
  active:    { label: 'Aktywna',   color: '#38a169' },
  suspended: { label: 'Zawies.',   color: '#dd6b20' },
  cancelled: { label: 'Anulowana', color: '#e53e3e' },
  expired:   { label: 'Wygasła',   color: '#718096' },
}

export default function Policies() {
  const [statusFilter, setStatus] = useState('')
  const [search, setSearch]       = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['policies', statusFilter],
    queryFn:  () => getPolicies(statusFilter ? { status: statusFilter } : {}),
  })

  const items = (data?.items || []).filter((p: any) =>
    !search || p.policy_number.includes(search) || p.product_name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Polisy</h1>

      <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
        <input
          placeholder="Szukaj po numerze lub produkcie..."
          style={{ padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14, width: 300 }}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select
          style={{ padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 }}
          value={statusFilter}
          onChange={e => setStatus(e.target.value)}
        >
          <option value="">Wszystkie statusy</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
      </div>

      {isLoading && <p style={{ color: '#718096' }}>Ładowanie polis...</p>}

      <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f7fafc' }}>
              {['Nr polisy', 'Produkt', 'Ubezpieczony', 'Suma ubezp.', 'Składka', 'Ważna od', 'Ważna do', 'Status'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#4a5568', borderBottom: '1px solid #e2e8f0' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((p: any) => {
              const s = STATUS_LABELS[p.status] || { label: p.status, color: '#718096' }
              const insured = p.insured_data?.name || '–'
              return (
                <tr key={p.id} style={{ borderBottom: '1px solid #f0f4f8' }}>
                  <td style={{ padding: '12px 16px', fontSize: 14, fontWeight: 600 }}>{p.policy_number}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{p.product_name}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{insured}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{p.sum_insured?.toLocaleString()} PLN</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{p.gross_premium} PLN</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{p.start_date}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{p.end_date}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ background: s.color, color: '#fff', padding: '3px 10px', borderRadius: 20, fontSize: 11 }}>{s.label}</span>
                  </td>
                </tr>
              )
            })}
            {!isLoading && items.length === 0 && (
              <tr><td colSpan={8} style={{ padding: 32, textAlign: 'center', color: '#a0aec0' }}>Brak polis spełniających kryteria</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12, color: '#a0aec0', marginTop: 12 }}>Łącznie: {data?.total || 0} polis</p>
    </div>
  )
}
