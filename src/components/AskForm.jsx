import { useState } from 'react'
import { Link } from 'react-router-dom'
import { STATIC_MODE } from '../config.js'
import { api } from '../api.js'
import ContactFields from './ContactFields.jsx'
import { contactProblem, normalizeMobile } from '../contact.js'

const REASONS = [
  { id: 'book', label: 'Book a clinic visit' },
  { id: 'yakap', label: 'Ask about Yakap' },
  { id: 'order', label: 'Order or track medicines' },
  { id: 'branch', label: 'Find the nearest branch' },
]

/* The "Send a request" form (POST /inquiries). Lives on the Ask us page;
   staff read the requests under Admin → Inquiries. */
export default function AskForm() {
  const [form, setForm] = useState({ name: '', mobile: '', email: '', reason: 'book', message: '' })
  const [contactMethod, setContactMethod] = useState('mobile')
  const [sentCount, setSentCount] = useState(0)
  const [status, setStatus] = useState('idle') // idle | sending | sent | error
  const [errorText, setErrorText] = useState('')
  const problem = !form.name.trim()
    ? 'Enter your full name.'
    : contactProblem({ method: contactMethod, phone: form.mobile, email: form.email })

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (STATIC_MODE) return
    if (problem) return
    setStatus('sending')
    try {
      await api.post('/inquiries', {
        ...form,
        name: form.name.trim(),
        mobile: normalizeMobile(form.mobile),
        email: form.email.trim(),
      })
      setStatus('sent')
      setForm({ name: '', mobile: '', email: '', reason: 'book', message: '' })
      setSentCount((n) => n + 1) // fresh contact fields, no leftover errors
    } catch (err) {
      /* The API explains what to fix (bad number, too many sends); show that,
         but not the developer hints api.js uses when the server is down. */
      const msg = err?.message || ''
      setErrorText(/npm run dev|server is not running|Cannot reach/i.test(msg) ? '' : msg)
      setStatus('error')
    }
  }

  return (
    <div className="cm-form-card">
      <div className="cm-form-head">
        <div>
          <h2>Send a request</h2>
          <p>Questions about appointments, medicines, or a branch? Leave your mobile number or email and our care desk will get back to you.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="cm-form">
        <div className="cm-form-row">
          <label>
            Full name
            <input
              type="text"
              placeholder="Juan dela Cruz"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              required
            />
          </label>
        </div>

        <ContactFields
          key={sentCount}
          method={contactMethod}
          onMethod={setContactMethod}
          phone={form.mobile}
          onPhone={(v) => update('mobile', v)}
          email={form.email}
          onEmail={(v) => update('email', v)}
        />

        <fieldset className="cm-reason">
          <legend>Reason for contacting</legend>
          <div className="cm-reason-grid">
            {REASONS.map((r) => (
              <label key={r.id} className={`cm-reason-option ${form.reason === r.id ? 'is-active' : ''}`}>
                <input
                  type="radio"
                  name="reason"
                  value={r.id}
                  checked={form.reason === r.id}
                  onChange={() => update('reason', r.id)}
                />
                <span className="cm-reason-dot" />
                {r.label}
              </label>
            ))}
          </div>
        </fieldset>

        <label>
          Message
          <textarea
            rows={4}
            placeholder="Tell us your preferred branch, service, and schedule."
            value={form.message}
            onChange={(e) => update('message', e.target.value)}
          />
        </label>

        <div aria-live="polite">
          {status === 'sent' && <p className="success-box">Your request has been sent — we'll get back to you shortly.</p>}
        </div>
        {status === 'error' && (
          <p className="error-box" role="alert">
            {errorText || 'Something went wrong.'} Please try again or call the care desk.
          </p>
        )}

        <div className="cm-form-actions">
          {problem && !STATIC_MODE && (
            <p className="wizard-hint" id="ask-hint">
              {problem}
            </p>
          )}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={status === 'sending' || (!STATIC_MODE && !!problem)}
            aria-describedby={problem ? 'ask-hint' : undefined}
          >
            {status === 'sending' ? 'Sending…' : 'Send request'}
          </button>
          {STATIC_MODE ? (
            <Link to="/branches" className="btn btn-secondary">Find a Yakap Clinic</Link>
          ) : (
            <Link to="/book" className="btn btn-secondary">Book a visit instead</Link>
          )}
        </div>
      </form>
    </div>
  )
}
