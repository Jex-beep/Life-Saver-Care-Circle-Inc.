import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, getBranches } from '../api.js'
import { branchBadges } from './Branches.jsx'
import { shortBranchName } from '../data/branches.js'
import { CheckCircleIcon } from '../components/Icons.jsx'
import Pager from '../components/Pager.jsx'
import ContactFields from '../components/ContactFields.jsx'
import { contactProblem, normalizeMobile } from '../contact.js'
import FooterPage from '../components/FooterPage.jsx'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const pad2 = (n) => String(n).padStart(2, '0')

/* Month grid showing per-day availability from GET /branches/:id/availability */
function AvailabilityCalendar({ cursor, onCursor, days, selected, onSelect, loading }) {
  const now = new Date()
  const atCurrentMonth = cursor.y === now.getFullYear() && cursor.m === now.getMonth() + 1
  const firstWeekday = new Date(cursor.y, cursor.m - 1, 1).getDay()
  const daysInMonth = new Date(cursor.y, cursor.m, 0).getDate()

  const move = (delta) => {
    let y = cursor.y
    let m = cursor.m + delta
    if (m < 1) { m = 12; y-- }
    if (m > 12) { m = 1; y++ }
    onCursor({ y, m })
  }

  return (
    <div className="cal">
      <div className="cal-head">
        <button type="button" className="cal-nav" onClick={() => move(-1)} disabled={atCurrentMonth} aria-label="Previous month">
          ‹
        </button>
        <span className="cal-title">{MONTHS[cursor.m - 1]} {cursor.y}</span>
        <button type="button" className="cal-nav" onClick={() => move(1)} aria-label="Next month">
          ›
        </button>
      </div>
      <div className="cal-grid" role="grid" aria-busy={loading}>
        {WEEKDAYS.map((w) => (
          <span key={w} className="cal-weekday">{w}</span>
        ))}
        {Array.from({ length: firstWeekday }).map((_, i) => (
          <span key={`pad-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const date = `${cursor.y}-${pad2(cursor.m)}-${pad2(i + 1)}`
          const info = days?.[date]
          const status = info?.status || 'closed'
          const clickable = status === 'available' || status === 'limited'
          return (
            <button
              key={date}
              type="button"
              className={`cal-day is-${status} ${selected === date ? 'is-selected' : ''}`}
              disabled={!clickable}
              onClick={() => onSelect(date)}
              title={
                info && status !== 'past' && status !== 'closed'
                  ? `${info.remaining} of ${info.capacity} slots left`
                  : undefined
              }
            >
              {i + 1}
            </button>
          )
        })}
      </div>
      <div className="cal-legend">
        <span><i className="dot dot-available" /> Available</span>
        <span><i className="dot dot-limited" /> Few slots left</span>
        <span><i className="dot dot-full" /> Fully booked</span>
        <span><i className="dot dot-closed" /> Closed</span>
      </div>
    </div>
  )
}

const STEPS = ['Branch', 'Service', 'Date & details', 'Review']

const longDate = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

export default function Book() {
  const [params] = useSearchParams()
  const [branches, setBranches] = useState([])
  const [services, setServices] = useState([])
  const [error, setError] = useState('')

  const presetBranch = params.get('branch') ? Number(params.get('branch')) : null
  const [branchId, setBranchId] = useState(presetBranch)
  const [serviceId, setServiceId] = useState(null)
  const [date, setDate] = useState(null)
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() + 1 }
  })
  const [avail, setAvail] = useState(null)
  const [availLoading, setAvailLoading] = useState(false)
  const [slots, setSlots] = useState(null)
  const [time, setTime] = useState(null)
  const [form, setForm] = useState({ patient_name: '', phone: '', email: '', philhealth_no: '', notes: '' })
  const [contactMethod, setContactMethod] = useState('mobile')
  const [submitting, setSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState(null)

  /* The patient moves between steps with Back / Next; choices made on earlier
     steps are kept. Coming from a branch's "Book here" link skips step 1. */
  const [step, setStep] = useState(presetBranch ? 2 : 1)
  const topRef = useRef(null)
  const firstRender = useRef(true)

  useEffect(() => {
    Promise.all([getBranches(), api.get('/services')])
      .then(([b, s]) => {
        setBranches(b.filter((x) => !x.target_client.includes('Drug Store')))
        setServices(s)
      })
      .catch((e) => setError(e.message))
  }, [])

  // load the month availability overview whenever branch/month changes
  useEffect(() => {
    setAvail(null)
    if (!branchId) return
    setAvailLoading(true)
    api
      .get(`/branches/${branchId}/availability?year=${cursor.y}&month=${cursor.m}`)
      .then(setAvail)
      .catch((e) => setError(e.message))
      .finally(() => setAvailLoading(false))
  }, [branchId, cursor])

  // load slots whenever branch/date changes
  useEffect(() => {
    setSlots(null)
    if (!branchId || !date) return
    api
      .get(`/branches/${branchId}/slots?date=${date}`)
      .then(setSlots)
      .catch((e) => setError(e.message))
  }, [branchId, date])

  /* Each step starts at the top of the form, and focus moves to its heading
     so screen readers announce the new step. */
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    topRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    document.getElementById('book-step-title')?.focus({ preventScroll: true })
  }, [step])

  const branch = useMemo(() => branches.find((b) => b.id === branchId), [branches, branchId])
  const service = useMemo(() => services.find((s) => s.id === serviceId), [services, serviceId])

  /* The date and time belong to a branch's schedule: a different branch
     clears them. The chosen service and the patient's details stay. */
  function chooseBranch(id) {
    if (id !== branchId) {
      setDate(null)
      setTime(null)
    }
    setBranchId(id)
  }

  function chooseDate(d) {
    if (d !== date) setTime(null)
    setDate(d)
  }

  const update = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }))

  /* Why Next is disabled on the current step (null = the step is complete). */
  const blocker =
    step === 1 ? (!branchId ? 'Choose a branch to continue.' : null)
    : step === 2 ? (!serviceId ? 'Choose a service to continue.' : null)
    : step === 3
      ? !date ? 'Pick a date on the calendar.'
        : !time ? 'Pick a time.'
        : !form.patient_name.trim() ? 'Enter your full name.'
        : contactProblem({ method: contactMethod, ...form })
    : null

  async function submit() {
    setSubmitting(true)
    setError('')
    try {
      const result = await api.post('/bookings', {
        branch_id: branchId,
        service_id: serviceId,
        booking_date: date,
        booking_time: time,
        ...form,
        patient_name: form.patient_name.trim(),
        phone: normalizeMobile(form.phone),
        email: form.email.trim(),
      })
      setConfirmation(result)
    } catch (err) {
      setError(err.message)
      // Someone else took the time while the patient was reviewing: pick again.
      if (err.message.includes('slot')) {
        setTime(null)
        setStep(3)
        api.get(`/branches/${branchId}/slots?date=${date}`).then(setSlots).catch(() => {})
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmation) {
    const confirmedPage = (
      <div className="hp-section">
        <div className="confirm-card">
          <CheckCircleIcon size={52} className="confirm-icon" />
          <h2>Booking received</h2>
          <p className="confirm-lead">
            The branch will check its schedule and confirm your visit. Use your reference number to see
            when it's confirmed:
          </p>
          <p className="reference">{confirmation.reference}</p>
          <div className="confirm-details">
            <p><strong>{branch?.name}</strong></p>
            <p>{service?.name}</p>
            <p>
              {confirmation.booking_date ? longDate(String(confirmation.booking_date).slice(0, 10)) : ''} at{' '}
              {confirmation.booking_time?.slice(0, 5)}
            </p>
          </div>
          <p className="muted confirm-note">
            If the branch hasn't confirmed it by the end of the day before your visit, the booking is
            cancelled and the time opens up for others. You can book again or call the branch.
          </p>
          <div className="hero-actions" style={{ justifyContent: 'center' }}>
            <Link to={`/track?ref=${confirmation.reference}`} className="btn btn-primary">Check its status</Link>
            <Link to="/" className="btn btn-secondary">Back to Home</Link>
          </div>
        </div>
      </div>
    )
    return (
      <Pager
        pages={[
          { id: 'received', label: 'Booking received', content: confirmedPage },
          { id: 'contact', label: 'Contact Us', content: <FooterPage />, scroll: true },
        ]}
      />
    )
  }

  /* What has been chosen so far, shown on steps 2 and 3 (step 4 lists it all). */
  const chosen = (
    <dl className="book-chosen">
      {branch && (
        <div>
          <dt>Branch</dt>
          <dd>{shortBranchName(branch.name)}</dd>
        </div>
      )}
      {step > 2 && service && (
        <div>
          <dt>Service</dt>
          <dd>{service.name}</dd>
        </div>
      )}
    </dl>
  )

  const stepTitles = {
    1: 'Choose a branch',
    2: 'Choose a service',
    3: 'Pick a date and time, then add your details',
    4: 'Review your booking',
  }

  const wizardPage = (
    <div className="hp-section book-page" ref={topRef}>
      <span className="section-eyebrow">Appointments</span>
      <h2>Book an Appointment</h2>

      <ol className="steps" aria-label="Booking steps">
        {STEPS.map((label, i) => (
          <li
            key={label}
            data-num={i + 1}
            className={`step ${step === i + 1 ? 'current' : step > i + 1 ? 'done' : ''}`}
            aria-current={step === i + 1 ? 'step' : undefined}
          >
            {label}
          </li>
        ))}
      </ol>

      <div className="book-step">
        <p className="book-step-count">Step {step} of {STEPS.length}</p>
        <h3 id="book-step-title" className="book-step-title" tabIndex={-1}>
          {stepTitles[step]}
        </h3>

        {(step === 2 || step === 3) && chosen}

        {error && <p className="error-box" role="alert">{error}</p>}

        {/* Step 1: branch */}
        {step === 1 && (
          <div className="branch-grid">
            {branches.map((b) => {
              const selected = b.id === branchId
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`branch-card selectable ${selected ? 'is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => chooseBranch(b.id)}
                >
                  {selected && <CheckCircleIcon size={22} className="selectable-check" />}
                  <div className="branch-badges">
                    {branchBadges(b.target_client).map((badge) => (
                      <span key={badge.label} className={`badge ${badge.cls}`}>{badge.label}</span>
                    ))}
                  </div>
                  <h3 title={b.name}>{shortBranchName(b.name)}</h3>
                  <p className="branch-loc">{b.city}, {b.province}</p>
                </button>
              )
            })}
            {branches.length === 0 && !error && <p className="muted center">Loading branches…</p>}
          </div>
        )}

        {/* Step 2: service */}
        {step === 2 && (
          <div className="services-grid">
            {services.map((s) => {
              const selected = s.id === serviceId
              return (
                <button
                  key={s.id}
                  type="button"
                  className={`service-card selectable ${selected ? 'is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => setServiceId(s.id)}
                >
                  {selected && <CheckCircleIcon size={22} className="selectable-check" />}
                  <h3>{s.name}</h3>
                  <p>{s.description}</p>
                  <p className="muted">{s.duration_min} minutes</p>
                </button>
              )
            })}
          </div>
        )}

        {/* Step 3: date, time and the patient's details */}
        {step === 3 && (
          <>
            <div className="date-time-layout">
              <AvailabilityCalendar
                cursor={cursor}
                onCursor={setCursor}
                days={avail?.days}
                selected={date}
                onSelect={chooseDate}
                loading={availLoading}
              />

              <div className="slot-pane">
                {!date && (
                  <p className="muted slot-hint">
                    Pick an available date on the calendar to see its time slots.
                  </p>
                )}
                {date && !slots && <p className="muted slot-hint">Checking {date}…</p>}
                {date && slots && !slots.open && (
                  <p className="error-box">This branch is closed on that date — try another day.</p>
                )}
                {date && slots?.open && (
                  <>
                    <p className="slot-pane-title">{longDate(date)}</p>
                    {slots.sessions?.length > 0 && (
                      <div className="session-chips">
                        {slots.sessions.map((s) => (
                          <span key={s.id} className={`session-chip ${s.remaining === 0 ? 'is-full' : ''}`}>
                            <strong>{s.start_time}–{s.end_time}</strong>
                            {s.note && <em>{s.note}</em>}
                            <span>{s.remaining === 0 ? 'Full' : `${s.remaining} of ${s.max_patients} left`}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="slot-grid" role="group" aria-label="Available times">
                      {slots.slots.map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          className={`slot ${time === s.time ? 'is-selected' : ''}`}
                          aria-pressed={time === s.time}
                          disabled={!s.available}
                          onClick={() => setTime(s.time)}
                        >
                          {s.time}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="form-card book-details">
              <h3>Your details</h3>
              <label>
                Full name *
                <input required autoComplete="name" value={form.patient_name} onChange={update('patient_name')} />
              </label>
              <ContactFields
                method={contactMethod}
                onMethod={setContactMethod}
                phone={form.phone}
                onPhone={(v) => setForm((f) => ({ ...f, phone: v }))}
                email={form.email}
                onEmail={(v) => setForm((f) => ({ ...f, email: v }))}
              />
              <label>
                PhilHealth number (optional)
                <input value={form.philhealth_no} onChange={update('philhealth_no')} />
              </label>
              <label>
                Notes for the clinic (optional)
                <textarea rows="3" value={form.notes} onChange={update('notes')} />
              </label>
            </div>
          </>
        )}

        {/* Step 4: review */}
        {step === 4 && (
          <div className="form-card book-review">
            <dl className="review-list">
              {[
                ['Branch', branch?.name, 1],
                ['Service', service?.name, 2],
                ['Date', date && longDate(date), 3],
                ['Time', time, 3],
                ['Full name', form.patient_name, 3],
                ['Contact us by', contactMethod === 'email' ? 'Email' : 'Mobile number', 3],
                ['Mobile number', form.phone ? normalizeMobile(form.phone) : '—', 3],
                ['Email', form.email || '—', 3],
                ['PhilHealth number', form.philhealth_no || '—', 3],
                ['Notes', form.notes || '—', 3],
              ].map(([label, value, editStep]) => (
                <div key={label} className="review-row">
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                  <button type="button" className="link-btn" onClick={() => setStep(editStep)}>
                    Change<span className="visually-hidden"> {label.toLowerCase()}</span>
                  </button>
                </div>
              ))}
            </dl>
          </div>
        )}

        <div className="wizard-nav">
          {step > 1 ? (
            <button type="button" className="btn btn-secondary" onClick={() => setStep(step - 1)}>
              ‹ Back
            </button>
          ) : (
            <span />
          )}
          <div className="wizard-next">
            {blocker && (
              <p className="wizard-hint" id="wizard-hint">
                {blocker}
              </p>
            )}
            {step < 4 ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!!blocker}
                aria-describedby={blocker ? 'wizard-hint' : undefined}
                onClick={() => setStep(step + 1)}
              >
                Next ›
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={submitting} onClick={submit}>
                {submitting ? 'Sending…' : 'Send booking request'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <Pager
      pages={[
        { id: 'book', label: 'Book an Appointment', scroll: true, content: wizardPage },
        { id: 'contact', label: 'Contact Us', content: <FooterPage />, scroll: true },
      ]}
    />
  )
}
