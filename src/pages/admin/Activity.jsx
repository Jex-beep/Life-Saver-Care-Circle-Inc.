import { useEffect, useMemo, useState } from 'react'
import { adminApi, getAdminBranches } from '../../api.js'
import { useAdmin } from './AdminRoutes.jsx'

/**
 * Activity logs in three windows: Booking, Pharmacy and Staff. Who did what
 * and when, newest first. The corporate admin sees every branch; managers
 * see their own branch only (the server enforces it). Nothing here can be
 * edited or deleted.
 */

const WINDOWS = [
  { value: 'booking', label: 'Booking', intro: 'Bookings confirmed, cancelled, completed or marked no-show, and the ones the system cancelled because nobody confirmed them in time.' },
  { value: 'pharmacy', label: 'Pharmacy', intro: 'Stock coming in and going out, online orders moving along and being paid, and medicines a branch starts carrying or changes.' },
  { value: 'staff', label: 'Staff', intro: 'Accounts created and changed, passwords reset or changed, and accounts locked, unlocked, disabled or re-enabled.' },
]

const ACTIONS = {
  booking_confirmed: ['Confirmed booking', 'good'],
  booking_cancelled: ['Cancelled booking', 'bad'],
  booking_completed: ['Marked completed', 'good'],
  booking_no_show: ['Marked no-show', 'warn'],
  booking_auto_cancelled: ['Cancelled: not confirmed in time', 'bad'],
  order_placed: ['Order set to placed', ''],
  order_preparing: ['Order being prepared', ''],
  order_ready: ['Order ready for pickup', 'good'],
  order_completed: ['Order completed', 'good'],
  order_cancelled: ['Order cancelled', 'bad'],
  payment_unpaid: ['Payment set to unpaid', 'warn'],
  payment_for_verification: ['Payment to verify', 'warn'],
  payment_paid: ['Payment verified', 'good'],
  medicine_added: ['Started carrying medicine', 'good'],
  medicine_settings_changed: ['Changed medicine settings', ''],
  stock_stock_in: ['Stocked in', 'good'],
  stock_walkin_sale: ['Sold at counter', ''],
  stock_online_order: ['Sold online', ''],
  stock_returned: ['Returned to stock', 'good'],
  stock_expired: ['Removed: expired', 'bad'],
  stock_damaged: ['Removed: damaged', 'bad'],
  stock_adjustment: ['Count corrected', 'warn'],
  account_created: ['Created account', 'good'],
  name_changed: ['Changed name', ''],
  role_changed: ['Changed role', 'warn'],
  branch_changed: ['Moved to another branch', 'warn'],
  password_reset: ['Reset password', 'warn'],
  password_changed: ['Changed own password', ''],
  account_locked: ['Account locked', 'bad'],
  account_unlocked: ['Account unlocked', 'good'],
  account_disabled: ['Disabled account', 'bad'],
  account_enabled: ['Re-enabled account', 'good'],
}

const ROLE_NAMES = { super: 'Corporate admin', manager: 'Branch manager', handler: 'Branch handler' }
const SETTING_NAMES = { low_stock_at: 'Low-stock alert at', is_available: 'Available' }

const phDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
const daysAgo = (n) => phDay(new Date(Date.now() - n * 86_400_000))
const when = (iso) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

const fromTo = (d, name = (v) => v) => `${name(d.from) ?? '—'} → ${name(d.to) ?? '—'}`

/* The details column, in plain words. */
function describe(entry) {
  const d = entry.details || {}
  if (entry.action.startsWith('stock_')) {
    const parts = [`${d.delta > 0 ? '+' : ''}${d.delta} units, ${d.stock_after} left`]
    if (d.order_reference) parts.push(`order ${d.order_reference}`)
    if (d.note) parts.push(d.note)
    return parts.join(' · ')
  }
  if (entry.action.startsWith('booking_')) {
    return [d.patient, d.date && new Date(`${String(d.date).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })]
      .filter(Boolean)
      .join(' · ')
  }
  switch (entry.action) {
    case 'medicine_added':
      return `Opening stock ${d.opening_stock ?? 0}, low-stock alert at ${d.low_stock_at ?? '—'}`
    case 'medicine_settings_changed':
      return Object.entries(d)
        .map(([k, v]) => `${SETTING_NAMES[k] || k}: ${typeof v === 'boolean' ? (v ? 'yes' : 'no') : v}`)
        .join(' · ')
    case 'account_created':
      return [d.username && `@${d.username}`, ROLE_NAMES[d.role], d.branch].filter(Boolean).join(' · ')
    case 'role_changed':
      return fromTo(d, (r) => ROLE_NAMES[r] || r)
    case 'name_changed':
    case 'branch_changed':
      return fromTo(d, (v) => v || 'No branch')
    case 'account_locked':
      return `${d.failed_logins ?? 5} wrong passwords in a row`
    case 'password_reset':
      return d.also_unlocked ? 'Temporary password given; account also unlocked' : 'Temporary password given'
    default:
      return ''
  }
}

export default function Activity() {
  const { isSuper } = useAdmin()
  const [area, setArea] = useState('booking')
  const [from, setFrom] = useState(daysAgo(6))
  const [to, setTo] = useState(phDay())
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [branchId, setBranchId] = useState('')
  const [branches, setBranches] = useState([])
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (isSuper) getAdminBranches().then(setBranches).catch(() => {})
  }, [isSuper])

  /* Search waits for a pause in typing. */
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])

  const badRange = from && to && from > to

  useEffect(() => {
    if (badRange) return
    const params = new URLSearchParams({ area })
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (query) params.set('q', query)
    if (isSuper && branchId) params.set('branch_id', branchId)
    let stale = false
    setLoading(true)
    adminApi
      .get(`/activity?${params}`)
      .then((result) => {
        if (stale) return
        setData(result)
        setError('')
      })
      .catch((e) => !stale && setError(e.message))
      .finally(() => !stale && setLoading(false))
    return () => {
      stale = true
    }
  }, [area, from, to, query, branchId, isSuper, badRange])

  const win = WINDOWS.find((w) => w.value === area)
  const rows = useMemo(() => data?.rows || [], [data])
  const showBranch = isSuper && !branchId

  return (
    <>
      <div className="activity-tabs" role="tablist" aria-label="Activity log">
        {WINDOWS.map((w) => (
          <button
            key={w.value}
            type="button"
            role="tab"
            id={`tab-${w.value}`}
            aria-selected={area === w.value}
            aria-controls="activity-panel"
            className={area === w.value ? 'is-active' : ''}
            onClick={() => setArea(w.value)}
          >
            {w.label}
          </button>
        ))}
      </div>

      <section id="activity-panel" role="tabpanel" aria-labelledby={`tab-${area}`} className="activity-panel">
        <p className="adm-intro">{win.intro}</p>

        <div className="filter-bar">
          {isSuper && (
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} aria-label="Branch">
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          <label className="filter-field">
            From
            <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="filter-field">
            To
            <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          <input
            type="search"
            className="activity-search"
            placeholder={area === 'staff' ? 'Search a person' : area === 'booking' ? 'Search a person or booking reference' : 'Search a person, medicine or order'}
            aria-label="Search the log"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        {badRange && <p className="error-box" role="alert">The start date is after the end date.</p>}
        {error && <p className="error-box" role="alert">{error}</p>}
        {data && !data.logReady && (
          <p className="notice-box">
            {area === 'pharmacy'
              ? 'Showing stock changes only. Order and medicine changes are logged once migration 009 has been run on the database.'
              : 'This log starts once migration 009 has been run on the database.'}
          </p>
        )}

        <p className="adm-count" aria-live="polite">
          {loading ? 'Loading…' : `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}${rows.length >= 300 ? ' (the latest 300; narrow the dates to see more)' : ''}`}
        </p>

        {!loading && rows.length === 0 && !error && !badRange && <p className="adm-empty">Nothing was recorded in this window for these dates.</p>}

        {rows.length > 0 && (
          <div className="report-table-wrap">
            <table className="admin-table activity-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>What</th>
                  <th>{area === 'booking' ? 'Booking' : area === 'staff' ? 'Account' : 'Medicine or order'}</th>
                  {showBranch && <th>Branch</th>}
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => {
                  const [label, tone] = ACTIONS[e.action] || [e.action.replace(/_/g, ' '), '']
                  return (
                    <tr key={e.id}>
                      <td className="nowrap">{when(e.occurred_at)}</td>
                      <td>{e.actor_name || (e.actor_id ? 'Former staff' : 'System')}</td>
                      <td>
                        <span className={`activity-badge ${tone ? `is-${tone}` : ''}`}>{label}</span>
                      </td>
                      <td className="activity-target">{e.target_label || '—'}</td>
                      {showBranch && <td>{e.branch_name || '—'}</td>}
                      <td className="activity-details">{describe(e)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
