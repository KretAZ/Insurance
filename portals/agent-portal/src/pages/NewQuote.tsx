import React, { useState } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { getProducts, calculatePremium, createPolicy } from '../api/client'

type Step = 'product' | 'insured' | 'calculate' | 'summary'

export default function NewQuote() {
  const [step, setStep]               = useState<Step>('product')
  const [selectedProduct, setProduct] = useState<any>(null)
  const [insuredData, setInsured]     = useState({ name: '', pesel: '', email: '', phone: '', birth_date: '' })
  const [sumInsured, setSumInsured]   = useState(100000)
  const [paymentFreq, setPaymentFreq] = useState('annual')
  const [quote, setQuote]             = useState<any>(null)
  const [created, setCreated]         = useState<any>(null)

  const { data: products } = useQuery({ queryKey: ['products', 'active'], queryFn: () => getProducts({ status: 'active' }) })

  const calcMut = useMutation({
    mutationFn: () => calculatePremium({
      product_code: selectedProduct.code,
      sum_insured:  sumInsured,
      insured_age:  insuredData.birth_date ? new Date().getFullYear() - new Date(insuredData.birth_date).getFullYear() : undefined,
      payment_freq: paymentFreq,
    }),
    onSuccess: (data) => { setQuote(data); setStep('summary') },
  })

  const bindMut = useMutation({
    mutationFn: () => createPolicy({
      product_code:  selectedProduct.code,
      product_name:  selectedProduct.name,
      channel:       'agent',
      insured_data:  insuredData,
      sum_insured:   sumInsured,
      gross_premium: quote.gross_premium,
      net_premium:   quote.net_premium,
      tax_amount:    quote.tax_amount,
      payment_freq:  paymentFreq,
      installment:   quote.installment,
      tariff_id:     quote.tariff_id,
      start_date:    new Date().toISOString().split('T')[0],
      end_date:      new Date(Date.now() + 365 * 86400000).toISOString().split('T')[0],
    }),
    onSuccess: (data) => setCreated(data),
  })

  const STEPS = ['product', 'insured', 'calculate', 'summary']
  const stepIdx = STEPS.indexOf(step)

  if (created) {
    return (
      <div style={s.successBox}>
        <div style={{ fontSize: 64 }}>🎉</div>
        <h2 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Polisa wystawiona!</h2>
        <p style={{ color: '#718096', marginBottom: 16 }}>Numer polisy: <b>{created.policy_number}</b></p>
        <p>Składka: <b>{created.gross_premium} PLN / rok</b></p>
        <button style={s.btn} onClick={() => { setCreated(null); setStep('product'); setProduct(null); setQuote(null) }}>
          Nowa oferta
        </button>
      </div>
    )
  }

  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 8 }}>Nowa oferta ubezpieczenia</h1>

      {/* Progress */}
      <div style={{ display: 'flex', gap: 0, marginBottom: 32, background: '#fff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        {['Wybór produktu', 'Dane ubezpieczonego', 'Kalkulacja', 'Podsumowanie'].map((label, i) => (
          <div key={label} style={{ flex: 1, padding: '16px 20px', background: i <= stepIdx ? '#1a365d' : '#edf2f7', color: i <= stepIdx ? '#fff' : '#a0aec0', textAlign: 'center', fontSize: 13, fontWeight: i === stepIdx ? 700 : 400 }}>
            <span style={{ marginRight: 6 }}>{i < stepIdx ? '✓' : i + 1}.</span>{label}
          </div>
        ))}
      </div>

      <div style={{ background: '#fff', borderRadius: 12, padding: 32, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
        {/* Step 1: Product */}
        {step === 'product' && (
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Wybierz produkt ubezpieczeniowy</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
              {(products?.items || []).map((p: any) => (
                <div key={p.id} onClick={() => { setProduct(p); setStep('insured') }}
                  style={{ border: `2px solid ${selectedProduct?.id === p.id ? '#1a365d' : '#e2e8f0'}`, borderRadius: 10, padding: 20, cursor: 'pointer', transition: 'all 0.15s' }}>
                  <div style={{ fontWeight: 700, marginBottom: 6 }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: '#718096' }}>{p.product_line}</div>
                  {p.min_sum && <div style={{ fontSize: 12, color: '#3182ce', marginTop: 8 }}>Od {p.min_sum.toLocaleString()} PLN</div>}
                </div>
              ))}
              {(products?.items || []).length === 0 && <p style={{ color: '#a0aec0' }}>Brak aktywnych produktów.</p>}
            </div>
          </div>
        )}

        {/* Step 2: Insured data */}
        {step === 'insured' && (
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Dane ubezpieczonego</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {[
                { key: 'name',       label: 'Imię i nazwisko', type: 'text' },
                { key: 'pesel',      label: 'PESEL',           type: 'text' },
                { key: 'birth_date', label: 'Data urodzenia',  type: 'date' },
                { key: 'email',      label: 'Email',           type: 'email' },
                { key: 'phone',      label: 'Telefon',         type: 'tel' },
              ].map(f => (
                <div key={f.key}>
                  <label style={s.label}>{f.label}</label>
                  <input style={s.input} type={f.type}
                    value={(insuredData as any)[f.key]}
                    onChange={e => setInsured(prev => ({ ...prev, [f.key]: e.target.value }))} />
                </div>
              ))}
            </div>
            <div style={{ marginTop: 24 }}>
              <label style={s.label}>Suma ubezpieczenia (PLN)</label>
              <input style={{ ...s.input, width: 240 }} type="number" value={sumInsured}
                min={selectedProduct?.min_sum || 10000} max={selectedProduct?.max_sum || 10000000}
                onChange={e => setSumInsured(Number(e.target.value))} />
            </div>
            <div style={{ marginTop: 16 }}>
              <label style={s.label}>Częstotliwość płatności</label>
              <select style={{ ...s.input, width: 240 }} value={paymentFreq} onChange={e => setPaymentFreq(e.target.value)}>
                <option value="annual">Roczna</option>
                <option value="semi_annual">Półroczna</option>
                <option value="quarterly">Kwartalna</option>
                <option value="monthly">Miesięczna</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 12, marginTop: 24 }}>
              <button style={s.btnSecondary} onClick={() => setStep('product')}>Wstecz</button>
              <button style={s.btn} onClick={() => calcMut.mutate()}>
                {calcMut.isPending ? 'Kalkulacja...' : 'Oblicz składkę'}
              </button>
            </div>
            {calcMut.isError && <p style={{ color: '#e53e3e', marginTop: 8 }}>Błąd kalkulacji. Sprawdź czy taryfa jest aktywna.</p>}
          </div>
        )}

        {/* Step 4: Summary */}
        {step === 'summary' && quote && (
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Podsumowanie oferty</h2>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 24 }}>
              <div style={s.summaryBox}>
                <h3 style={s.summaryTitle}>Produkt</h3>
                <div style={s.summaryRow}><span>Nazwa:</span><b>{selectedProduct.name}</b></div>
                <div style={s.summaryRow}><span>Suma ubezpieczenia:</span><b>{sumInsured.toLocaleString()} PLN</b></div>
                <div style={s.summaryRow}><span>Ubezpieczony:</span><b>{insuredData.name || '–'}</b></div>
              </div>
              <div style={s.summaryBox}>
                <h3 style={s.summaryTitle}>Składka</h3>
                <div style={s.summaryRow}><span>Składka brutto:</span><b style={{ color: '#1a365d', fontSize: 18 }}>{quote.gross_premium} PLN</b></div>
                <div style={s.summaryRow}><span>Składka netto:</span><b>{quote.net_premium} PLN</b></div>
                <div style={s.summaryRow}><span>Podatek:</span><b>{quote.tax_amount} PLN</b></div>
                <div style={s.summaryRow}><span>Rata:</span><b>{quote.installment} PLN / {paymentFreq === 'monthly' ? 'mies.' : paymentFreq === 'quarterly' ? 'kw.' : 'rok'}</b></div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              <button style={s.btnSecondary} onClick={() => setStep('insured')}>Wstecz</button>
              <button style={{ ...s.btn, background: '#38a169' }} onClick={() => bindMut.mutate()} disabled={bindMut.isPending}>
                {bindMut.isPending ? 'Wystawianie...' : '✓ Wystaw polisę'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

const s: Record<string, React.CSSProperties> = {
  label: { display: 'block', fontSize: 13, fontWeight: 600, color: '#4a5568', marginBottom: 6 },
  input: { width: '100%', padding: '10px 14px', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 14 },
  btn: { padding: '11px 28px', background: '#1a365d', color: '#fff', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer' },
  btnSecondary: { padding: '11px 28px', background: '#edf2f7', color: '#4a5568', border: 'none', borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: 'pointer' },
  successBox: { textAlign: 'center', padding: 64, background: '#fff', borderRadius: 12, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' },
  summaryBox: { background: '#f7fafc', borderRadius: 10, padding: 20 },
  summaryTitle: { fontSize: 14, fontWeight: 700, color: '#4a5568', marginBottom: 12 },
  summaryRow: { display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 14, borderBottom: '1px solid #e2e8f0' },
}
