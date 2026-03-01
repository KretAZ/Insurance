import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getClaims } from '../api/client'

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  registered:         { label: 'Zarejestrowana',  color: '#3182ce' },
  in_review:          { label: 'W weryfikacji',   color: '#ed8936' },
  documents_required: { label: 'Brak dok.',       color: '#dd6b20' },
  accepted:           { label: 'Zaakceptowana',   color: '#38a169' },
  rejected:           { label: 'Odrzucona',       color: '#e53e3e' },
  paid:               { label: 'Wypłacona',       color: '#805ad5' },
  closed:             { label: 'Zamknięta',       color: '#718096' },
}

export default function Claims() {
  const [statusFilter, setStatus] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['claims', statusFilter],
    queryFn:  () => getClaims(statusFilter ? { status: statusFilter } : {}),
  })

  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Szkody</h1>

      <div style={{ marginBottom: 20 }}>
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

      {isLoading && <p style={{ color: '#718096' }}>Ładowanie szkód...</p>}

      <div style={{ background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f7fafc' }}>
              {['Nr szkody', 'Nr polisy', 'Typ szkody', 'Data zdarzenia', 'Szacunkowa strata', 'Kwota zatwier.', 'Status'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: '#4a5568', borderBottom: '1px solid #e2e8f0' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data?.items || []).map((c: any) => {
              const s = STATUS_LABELS[c.status] || { label: c.status, color: '#718096' }
              return (
                <tr key={c.id} style={{ borderBottom: '1px solid #f0f4f8' }}>
                  <td style={{ padding: '12px 16px', fontSize: 14, fontWeight: 600 }}>{c.claim_number}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{c.policy_number}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{c.claim_type}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{c.loss_date}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{c.estimated_loss ? `${c.estimated_loss.toLocaleString()} PLN` : '–'}</td>
                  <td style={{ padding: '12px 16px', fontSize: 13 }}>{c.approved_amount ? `${c.approved_amount.toLocaleString()} PLN` : '–'}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ background: s.color, color: '#fff', padding: '3px 10px', borderRadius: 20, fontSize: 11 }}>{s.label}</span>
                  </td>
                </tr>
              )
            })}
            {!isLoading && (data?.items || []).length === 0 && (
              <tr><td colSpan={7} style={{ padding: 32, textAlign: 'center', color: '#a0aec0' }}>Brak szkód</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12, color: '#a0aec0', marginTop: 12 }}>Łącznie: {data?.total || 0} szkód</p>
    </div>
  )
}
