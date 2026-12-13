import { db } from './db.js'
import { logAfter } from './activityLog.js'

/* Pending bookings that no one confirmed by the end of the day before the
   appointment are cancelled, so their slot opens up again.

   There is no scheduler: the API runs this check itself before answering a
   request, at most once every CHECK_EVERY_MS. A Render instance that was
   asleep catches up on its first request, before it answers it. Dates are
   Philippine dates whatever timezone the server runs in. */

const CHECK_EVERY_MS = 10 * 60 * 1000
let lastRun = 0
let running = null

const PH_TODAY = `(now() AT TIME ZONE 'Asia/Manila')::date`

// booked before the appointment day and still pending on that day,
// or (same-day bookings) the day has passed
const EXPIRED = `status = 'pending'
  AND (booking_date < ${PH_TODAY}
       OR (booking_date = ${PH_TODAY} AND (created_at AT TIME ZONE 'Asia/Manila')::date < booking_date))`

export async function cancelUnconfirmedBookings() {
  try {
    const { rows } = await db.query(
      `UPDATE bookings SET status = 'cancelled', cancel_reason = 'not_confirmed' WHERE ${EXPIRED}
       RETURNING id, branch_id, reference, patient_name, booking_date`
    )
    /* Booking log: cancelled by the system, not a person. */
    for (const b of rows) {
      await logAfter({
        area: 'booking',
        action: 'booking_auto_cancelled',
        actor: null,
        branchId: b.branch_id,
        targetType: 'booking',
        targetId: b.id,
        targetLabel: b.reference,
        details: { patient: b.patient_name, date: b.booking_date, reason: 'not_confirmed' },
      })
    }
    return rows.length
  } catch (err) {
    // cancel_reason arrives with migration 008; cancel without it until then
    if (err.code !== '42703') throw err
    const { rowCount } = await db.query(`UPDATE bookings SET status = 'cancelled' WHERE ${EXPIRED}`)
    return rowCount
  }
}

/* Express middleware: run the check when it is due, then carry on.
   A failure is logged and never blocks the request. */
export function autoCancelMiddleware(_req, _res, next) {
  if (Date.now() - lastRun < CHECK_EVERY_MS) return next()
  if (!running) {
    lastRun = Date.now()
    running = cancelUnconfirmedBookings()
      .then((n) => {
        if (n) console.log(`[auto-cancel] ${n} unconfirmed booking(s) cancelled`)
      })
      .catch((err) => console.error('[auto-cancel]', err.message))
      .finally(() => {
        running = null
      })
  }
  running.then(next, next)
}
