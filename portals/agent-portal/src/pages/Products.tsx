import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getProducts } from '../api/client'

const LINE_LABELS: Record<string, string> = {
  property: 'Majątkowe', life: 'Życiowe', health: 'Zdrowotne',
  auto: 'Komunikacyjne', liability: 'OC', travel: 'Turystyczne', group: 'Grupowe',
}

export default function Products() {
  const [line, setLine] = useState('')
  const { data, isLoading } = useQuery({
    queryKey: ['products', line],
    queryFn: () => getProducts(line ? { product_line: line } : {}),
  })

  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Produkty ubezpieczeniowe</h1>
      <p style={{ color: '#718096', marginBottom: 24 }}>Dostępne produkty – katalog produktowy</p>

      <div style={{ marginBottom: 20 }}>
        <select
          style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 14 }}
          value={line}
          onChange={e => setLine(e.target.value)}
        >
          <option value="">Wszystkie linie</option>
          {Object.entries(LINE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </div>

      {isLoading && <p style={{ color: '#718096' }}>Ładowanie produktów...</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }}>
        {(data?.items || []).map((p: any) => (
          <ProductCard key={p.id} product={p} />
        ))}
        {!isLoading && data?.items?.length === 0 && (
          <p style={{ color: '#a0aec0', gridColumn: '1/-1' }}>Brak produktów w tej kategorii.</p>
        )}
      </div>
    </div>
  )
}

function ProductCard({ product }: { product: any }) {
  const statusColors: Record<string, string> = {
    active: '#38a169', draft: '#ed8936', deprecated: '#718096', withdrawn: '#e53e3e'
  }
  return (
    <div style={{ background: '#fff', borderRadius: 12, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <span style={{ fontSize: 11, background: '#edf2f7', padding: '2px 8px', borderRadius: 20, color: '#4a5568' }}>
          {LINE_LABELS[product.product_line] || product.product_line}
        </span>
        <span style={{ fontSize: 11, background: statusColors[product.status], color: '#fff', padding: '2px 8px', borderRadius: 20 }}>
          {product.status}
        </span>
      </div>
      <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{product.name}</h3>
      <p style={{ fontSize: 13, color: '#718096', marginBottom: 12 }}>{product.description || 'Brak opisu'}</p>
      <div style={{ fontSize: 12, color: '#a0aec0', borderTop: '1px solid #f0f4f8', paddingTop: 12 }}>
        <div>Kod: <b>{product.code}</b></div>
        <div>Wersja: <b>v{product.version}</b></div>
        {product.min_sum && <div>Suma od: <b>{product.min_sum} PLN</b></div>}
        {product.max_sum && <div>Suma do: <b>{product.max_sum} PLN</b></div>}
      </div>
    </div>
  )
}
