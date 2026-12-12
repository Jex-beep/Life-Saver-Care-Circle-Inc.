import { useCallback, useEffect, useState } from 'react'
import { adminApi } from '../../api.js'

/* Messages from the "Send a request" form on every Contact Us page. */

const REASON_LABELS = {
  book: 'Book a clinic visit',
  yakap: 'Ask about Yakap',
  order: 'Order or track medicines',
  branch: 'Find the nearest branch',
  other: 'Other',
}

const FILTERS = [
  { value: 'new', label: 'New' },
  { value: 'handled', label: 'Handled' },
  { value: 'all', label: 'All' },
]

function formatDate(iso) {
  return new Date(iso).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function Inquiries() {
  const [items, setItems] = useState(null)
  const [filter, setFilter] = useState('new')
  const [error, setError] = useState('')
  const [migrationNeeded, setMigrationNeeded] = useState(false)

  const load = useCallback(() => {
    adminApi
      .get('/inquiries')
      .then((data) => {
        setItems(Array.isArray(data) ? data : [])
        setMigrationNeeded(false)
      })
      .catch((e) => {
        if (e.message.includes('not set up yet')) setMigrationNeeded(true)
        else setError(e.message)
      })
  }, [])

  useEffect(load, [load])

  async function setStatus(item, status) {
    setError('')
    try {
      await adminApi.patch(`/inquiries/${item.id}`, { status })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete the message from ${item.name}? This cannot be undone.`)) return
    setError('')
    try {
      await adminApi.delete(`/inquiries/${item.id}`)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  if (migrationNeeded) {
    return (
      <section className="adm-card adm-panel">
        <h2>Inquiries</h2>
        <p className="muted" style={{ maxWidth: '60ch' }}>
          This feature needs a one-time database update. From the <code>server/</code> folder, run{' '}
          <code>node scripts/run-migrations.js migration-005-inquiries.sql</code>, then reload this page.
        </p>
      </section>
    )
  }

  const list = Array.isArray(items) ? items : []
  const shown = filter === 'all' ? list : list.filter((i) => i.status === filter)
  const newCount = list.filter((i) => i.status === 'new').length

  return (
    <>
      {error && <p className="error-box">{error}</p>}

      <section className="adm-card adm-panel">
        <div className="adm-panel-head">
          <h2>
            Messages from the website {newCount > 0 && <span className="pill pill-unpaid">{newCount} new</span>}
          </h2>
          <label>
            Show{' '}
            <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter messages">
              {FILTERS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted adm-panel-sub">
          Sent through the “Send a request” form on the Contact Us pages. Call or text the person back, then mark
          the message as handled.
        </p>

        {items === null && <p className="muted">Loading…</p>}
        {items !== null && shown.length === 0 && (
          <p className="muted">{filter === 'new' ? 'No new messages.' : 'No messages here.'}</p>
        )}

        {shown.map((i) => (
          <article key={i.id} className="ann-admin-row">
            <div>
              <div className="ann-admin-meta">
                <strong>{i.name}</strong>
                {i.mobile && <a href={`tel:${i.mobile.replace(/[^0-9+]/g, '')}`}>{i.mobile}</a>}
                {i.email && <a href={`mailto:${i.email}`}>{i.email}</a>}
                <span className="ann-chip">{REASON_LABELS[i.reason] || i.reason}</span>
                <span className="ann-admin-date">{formatDate(i.created_at)}</span>
                {i.status === 'handled' ? (
                  <span className="pill pill-confirmed">handled</span>
                ) : (
                  <span className="pill pill-unpaid">new</span>
                )}
              </div>
              {i.message ? (
                <p style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-wrap' }}>{i.message}</p>
              ) : (
                <p className="muted" style={{ margin: '0.4rem 0 0' }}>No message written.</p>
              )}
            </div>
            <div className="row-actions">
              {i.status === 'new' ? (
                <button onClick={() => setStatus(i, 'handled')}>Mark handled</button>
              ) : (
                <button onClick={() => setStatus(i, 'new')}>Mark as new</button>
              )}
              <button className="danger" onClick={() => remove(i)}>Delete</button>
            </div>
          </article>
        ))}
      </section>
    </>
  )
}
