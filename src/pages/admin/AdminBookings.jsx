import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { adminApi } from '../../api.js'
import { useAdmin } from './AdminRoutes.jsx'
import { BOOKING_LABELS } from './bookingLabels.js'

export default function AdminBookings() {
  const [params] = useSearchParams()
  const { isSuper } = useAdmin()
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [date, setDate] = useState('')
  const [status, setStatus] = useState(() => params.get('status') || '')
  const [error, setError] = useState('')

  const load = useCallback(() => {
    const q = new URLSearchParams()
    if (date) q.set('date', date)
    if (status) q.set('status', status)
    setLoading(true)
    adminApi
      .get(`/bookings?${q}`)
      .then(setBookings)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [date, status])

  useEffect(load, [load])

  async function setBookingStatus(id, newStatus) {
    try {
      await adminApi.patch(`/bookings/${id}`, { status: newStatus })
      load()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <>
      <p className="adm-intro">New bookings wait here until you confirm them. Confirm or cancel each one before the day of the visit.</p>
      {error && <p className="error-box">{error}</p>}
      <div className="filter-bar">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Visit date" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          <option value="pending">Pending (to confirm)</option>
          <option value="confirmed">Confirmed</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
          <option value="no_show">No-show</option>
        </select>
        <button type="button" className="link-btn" onClick={() => { setDate(''); setStatus('') }}>
          Clear filters
        </button>
      </div>

      <table className="admin-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Time</th>
            <th>Reference</th>
            <th>Patient</th>
            <th>Contact</th>
            <th>Service</th>
            {isSuper && <th>Branch</th>}
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id}>
              <td className="nowrap">{b.booking_date}</td>
              <td className="nowrap">{b.booking_time?.slice(0, 5)}</td>
              <td><code>{b.reference}</code></td>
              <td>
                {b.patient_name}
                {b.philhealth_no && <div className="muted small">PH: {b.philhealth_no}</div>}
              </td>
              <td>
                {b.phone || null}
                {b.email && <div className={b.phone ? 'muted small' : ''}>{b.email}</div>}
              </td>
              <td>{b.services?.name}</td>
              {isSuper && <td>{b.branches?.name}</td>}
              <td>
                <span className={`pill pill-${b.status}`}>{BOOKING_LABELS[b.status] || b.status}</span>
                {b.cancel_reason === 'not_confirmed' && <div className="muted small">not confirmed in time</div>}
              </td>
              <td className="row-actions-cell">
                <div className="row-actions">
                  {b.status === 'pending' && (
                    <>
                      <button onClick={() => setBookingStatus(b.id, 'confirmed')}>Confirm</button>
                      <button className="danger" onClick={() => setBookingStatus(b.id, 'cancelled')}>Cancel</button>
                    </>
                  )}
                  {b.status === 'confirmed' && (
                    <>
                      <button onClick={() => setBookingStatus(b.id, 'completed')}>Complete</button>
                      <button onClick={() => setBookingStatus(b.id, 'no_show')}>No-show</button>
                      <button className="danger" onClick={() => setBookingStatus(b.id, 'cancelled')}>Cancel</button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {loading && bookings.length === 0 && <p className="adm-empty">Loading bookings…</p>}
      {!loading && bookings.length === 0 && <p className="adm-empty">No bookings match these filters.</p>}
    </>
  )
}
