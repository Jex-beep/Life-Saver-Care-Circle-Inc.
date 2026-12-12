import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, peso } from '../api.js'
import Pager from '../components/Pager.jsx'
import FooterPage from '../components/FooterPage.jsx'

const STATUS_LABELS = {
  pending: 'Waiting for branch confirmation',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'Marked as no-show',
  placed: 'Received',
  preparing: 'Being prepared',
  ready: 'Ready for pickup',
}

/* What the patient should know about each booking status. */
function bookingNote(result) {
  if (result.status === 'pending') {
    return "The branch hasn't confirmed this visit yet. If it isn't confirmed by the end of the day before, it is cancelled automatically."
  }
  if (result.status === 'confirmed') return 'The branch has confirmed your visit. Please arrive a few minutes early.'
  if (result.status === 'cancelled' && result.cancel_reason === 'not_confirmed') {
    return "The branch couldn't confirm this visit in time, so it was cancelled and the slot was released. You can book again or call the branch."
  }
  return null
}

export default function Track() {
  const [params] = useSearchParams()
  const [ref, setRef] = useState(() => (params.get('ref') || '').toUpperCase())
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  // arriving from "Check its status" after booking: look it up straight away
  useEffect(() => {
    const preset = (params.get('ref') || '').trim().toUpperCase()
    if (!preset) return
    api.get(`/track/${encodeURIComponent(preset)}`).then(setResult).catch((err) => setError(err.message))
  }, [params])

  async function lookup(e) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setResult(null)
    try {
      setResult(await api.get(`/track/${encodeURIComponent(ref.trim())}`))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const lookupPage = (
    <div className="hp-section track-page">
      <span className="section-eyebrow">Reference lookup</span>
      <h2>Track Your Booking or Order</h2>
      <p className="section-sub">
        Enter the reference number you received — bookings start with <code>LS-BK</code>, pharmacy orders with{' '}
        <code>LS-OR</code>.
      </p>
      <form className="track-form" onSubmit={lookup}>
        <input
          required
          placeholder="e.g. LS-BK-7F3K2M"
          value={ref}
          onChange={(e) => setRef(e.target.value.toUpperCase())}
        />
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? 'Searching…' : 'Track'}
        </button>
      </form>

      {error && <p className="error-box">{error}</p>}

      {result?.type === 'booking' && (
        <div className="confirm-card">
          <h3>Booking {result.reference}</h3>
          <p className={`status-pill status-${result.status}`}>{STATUS_LABELS[result.status] || result.status}</p>
          {bookingNote(result) && <p className="track-note">{bookingNote(result)}</p>}
          <div className="confirm-details">
            <p><strong>{result.branches?.name}</strong> ({result.branches?.city})</p>
            <p>{result.services?.name}</p>
            <p>{result.booking_date} at {result.booking_time?.slice(0, 5)}</p>
            <p>Patient: {result.patient_name}</p>
            {result.branches?.phone && <p>Branch phone: {result.branches.phone}</p>}
          </div>
        </div>
      )}

      {result?.type === 'order' && (
        <div className="confirm-card">
          <h3>Order {result.reference}</h3>
          <p className={`status-pill status-${result.status}`}>{STATUS_LABELS[result.status] || result.status}</p>
          <div className="confirm-details">
            <p><strong>{result.branches?.name}</strong> ({result.branches?.city})</p>
            <ul className="order-items">
              {result.items.map((i) => (
                <li key={i.product_id}>
                  {i.qty} × {i.name} — {peso(i.price * i.qty)}
                </li>
              ))}
            </ul>
            <p><strong>Total: {peso(result.total)}</strong></p>
            <p>
              Payment: {result.payment_method === 'online' ? 'Online' : 'Pay at branch'} ·{' '}
              {result.payment_status === 'paid'
                ? 'Paid'
                : result.payment_status === 'for_verification'
                  ? 'Being verified'
                  : 'Unpaid'}
            </p>
          </div>
        </div>
      )}
    </div>
  )

  return (
    <Pager
      pages={[
        { id: 'track', label: 'Track a Reference', scroll: true, content: lookupPage },
        { id: 'contact', label: 'Contact Us', content: <FooterPage />, scroll: true },
      ]}
    />
  )
}
