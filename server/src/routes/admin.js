import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { db } from '../db.js'
import { buildDailyRows } from '../inventoryReport.js'
import { logActivity, logAfter, listActivity, AREAS } from '../activityLog.js'
import {
  validateNewAccount,
  validateAccountUpdate,
  passwordProblem,
  generateTempPassword,
  reachesLockLimit,
  MAX_FAILED_LOGINS,
} from '../accounts.js'
import { signAdminToken, requireAdmin, requireSuper, requireManager, isSuper, scopedBranchId } from '../auth.js'
import { localDateStr } from '../helpers.js'
import { parseMapEmbed } from '../maps.js'

const router = Router()

const INVENTORY_MIGRATION_HINT =
  'Medicine stock is not set up yet — run supabase/migration-004-inventory-roles-maps.sql against your RDS database.'

/* migration 004 adds branch_inventory, stock_movements, and adjust_stock() */
function isMissingInventory(err) {
  return /branch_inventory|stock_movements|adjust_stock/.test(err?.message || '')
}

/* Build a dynamic INSERT from a plain object of column:value pairs */
function buildInsert(table, obj, returning = '*') {
  const keys = Object.keys(obj)
  const cols = keys.map((k) => `"${k}"`).join(', ')
  const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ')
  const values = keys.map((k) => obj[k])
  return { text: `INSERT INTO ${table} (${cols}) VALUES (${placeholders}) RETURNING ${returning}`, values }
}

/* Build a dynamic UPDATE ... WHERE id = $n from a plain object */
function buildUpdate(table, id, obj, returning = '*') {
  const keys = Object.keys(obj)
  const setClause = keys.map((k, i) => `"${k}" = $${i + 1}`).join(', ')
  const values = keys.map((k) => obj[k])
  values.push(id)
  return { text: `UPDATE ${table} SET ${setClause} WHERE id = $${values.length} RETURNING ${returning}`, values }
}

/* ---------- Login ---------- */

const ACCOUNTS_MIGRATION_HINT =
  'Staff accounts need migration 009 first: run node scripts/run-migrations.js migration-009-activity-log-and-accounts.sql from the server folder.'

/* One more wrong password; at the limit the account locks until the corporate
   admin unlocks it. Before migration 009 the columns are missing: skipped. */
async function countFailedLogin(admin) {
  try {
    const { rows } = await db.query(
      `UPDATE admins SET failed_logins = failed_logins + 1,
              locked_at = CASE WHEN failed_logins + 1 >= $2 THEN now() ELSE locked_at END
       WHERE id = $1 RETURNING failed_logins, locked_at`,
      [admin.id, MAX_FAILED_LOGINS]
    )
    if (rows[0] && reachesLockLimit(rows[0].failed_logins) && rows[0].locked_at) {
      await logAfter({
        area: 'staff',
        action: 'account_locked',
        actor: null,
        branchId: admin.branch_id,
        targetType: 'admin',
        targetId: admin.id,
        targetLabel: admin.display_name || admin.username,
        details: { failed_logins: rows[0].failed_logins },
      })
    }
  } catch (err) {
    if (err.code !== '42703') console.error('[login]', err.message)
  }
}

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {}
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required' })

  try {
    const { rows } = await db.query(
      `SELECT a.*, b.name AS branch_name
       FROM admins a
       LEFT JOIN branches b ON b.id = a.branch_id
       WHERE a.username = $1 AND a.is_active = true
       LIMIT 1`,
      [username.toLowerCase().trim()]
    )
    const admin = rows[0] || null
    const passwordOk = !!admin && bcrypt.compareSync(password, admin.password_hash)
    /* Locked after too many wrong passwords. Said only to someone who knows
       the password, so the message does not reveal which accounts exist. */
    if (admin?.locked_at && passwordOk) {
      return res.status(423).json({
        error: `This account is locked after ${MAX_FAILED_LOGINS} wrong passwords in a row. Ask the corporate admin to unlock it.`,
      })
    }
    if (!passwordOk) {
      if (admin && !admin.locked_at) await countFailedLogin(admin)
      return res.status(401).json({ error: 'Invalid username or password' })
    }
    if (admin.failed_logins > 0) {
      await db.query('UPDATE admins SET failed_logins = 0 WHERE id = $1', [admin.id]).catch(() => {})
    }

    res.json({
      token: signAdminToken(admin),
      admin: {
        id: admin.id,
        username: admin.username,
        display_name: admin.display_name,
        role: admin.role,
        branch_id: admin.branch_id,
        branch_name: admin.branch_name || null,
        must_change_password: !!admin.must_change_password,
      },
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.use(requireAdmin)

/* ---------- My password ----------
   Anyone signed in may change their own password. After a reset this is the
   only thing a temporary password allows (see requireAdmin). Returns a fresh
   session so the person carries on without signing in again. */
router.post('/me/password', async (req, res) => {
  const { current_password, new_password } = req.body || {}
  const problem = passwordProblem(new_password)
  if (problem) return res.status(400).json({ error: problem })

  try {
    const { rows } = await db.query(
      `SELECT a.*, b.name AS branch_name FROM admins a LEFT JOIN branches b ON b.id = a.branch_id
       WHERE a.id = $1 AND a.is_active = true LIMIT 1`,
      [req.admin.id]
    )
    const me = rows[0]
    if (!me) return res.status(401).json({ error: 'Session expired, please log in again' })
    if (!bcrypt.compareSync(String(current_password || ''), me.password_hash)) {
      return res.status(400).json({ error: 'Your current password is not right.' })
    }
    if (bcrypt.compareSync(String(new_password), me.password_hash)) {
      return res.status(400).json({ error: 'Choose a password different from the current one.' })
    }

    const client = await db.connect()
    try {
      await client.query('BEGIN')
      await client.query(
        `UPDATE admins SET password_hash = $1, must_change_password = false, failed_logins = 0 WHERE id = $2`,
        [bcrypt.hashSync(String(new_password), 10), me.id]
      )
      await logActivity(client, {
        area: 'staff',
        action: 'password_changed',
        actor: req.admin,
        branchId: me.branch_id,
        targetType: 'admin',
        targetId: me.id,
        targetLabel: me.display_name || me.username,
      })
      await client.query('COMMIT')
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      if (err.code === '42703') return res.status(503).json({ error: ACCOUNTS_MIGRATION_HINT })
      throw err
    } finally {
      client.release()
    }

    const updated = { ...me, must_change_password: false }
    res.json({
      token: signAdminToken(updated),
      admin: {
        id: me.id,
        username: me.username,
        display_name: me.display_name,
        role: me.role,
        branch_id: me.branch_id,
        branch_name: me.branch_name || null,
        must_change_password: false,
      },
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Activity logs ----------
   Three windows: booking, pharmacy and staff. Corporate sees every branch
   (or one, with branch_id); managers see only their own branch; handlers
   have no access. */
router.get('/activity', async (req, res) => {
  if (req.admin.role !== 'super' && req.admin.role !== 'manager') {
    return res.status(403).json({ error: 'Only branch managers and the corporate admin can see the activity logs.' })
  }
  const area = AREAS.includes(req.query.area) ? req.query.area : null
  if (!area) return res.status(400).json({ error: 'Choose Booking, Pharmacy or Staff.' })
  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  const from = isDay(req.query.from) ? req.query.from : null
  const to = isDay(req.query.to) ? req.query.to : null
  if (from && to && from > to) return res.status(400).json({ error: 'The start date is after the end date.' })

  try {
    const result = await listActivity({
      area,
      branchId: scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null),
      from,
      to,
      q: typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '',
    })
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Dashboard summary ---------- */

router.get('/summary', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)
  const today = localDateStr()

  try {
    const bookingsParams = [today]
    let bookingsSql = `SELECT COUNT(*) FROM bookings WHERE booking_date = $1 AND status != 'cancelled'`
    if (branchId) {
      bookingsParams.push(branchId)
      bookingsSql += ` AND branch_id = $${bookingsParams.length}`
    }

    const ordersParams = [['placed', 'preparing']]
    let ordersSql = `SELECT COUNT(*) FROM orders WHERE status = ANY($1)`
    if (branchId) {
      ordersParams.push(branchId)
      ordersSql += ` AND branch_id = $${ordersParams.length}`
    }

    const verifyParams = []
    let verifySql = `SELECT COUNT(*) FROM orders WHERE payment_status = 'for_verification'`
    if (branchId) {
      verifyParams.push(branchId)
      verifySql += ` AND branch_id = $${verifyParams.length}`
    }

    const pendingParams = [today]
    let pendingSql = `SELECT COUNT(*) FROM bookings WHERE status = 'pending' AND booking_date >= $1`
    if (branchId) {
      pendingParams.push(branchId)
      pendingSql += ` AND branch_id = $${pendingParams.length}`
    }

    /* Low stock: still on the shelf but at or under the branch's restock limit.
       Out-of-stock (0) rows are left out — most medicines start at 0 and would drown the alert. */
    const lowParams = []
    let lowSql = `SELECT COUNT(*) FROM branch_inventory
                  WHERE is_available = true AND stock > 0 AND stock <= low_stock_at`
    if (branchId) {
      lowParams.push(branchId)
      lowSql += ` AND branch_id = $${lowParams.length}`
    }

    const [bookingsResult, ordersResult, verifyResult, pendingResult, lowResult] = await Promise.all([
      db.query(bookingsSql, bookingsParams),
      db.query(ordersSql, ordersParams),
      db.query(verifySql, verifyParams),
      db.query(pendingSql, pendingParams),
      db.query(lowSql, lowParams),
    ])

    res.json({
      todayBookings: Number(bookingsResult.rows[0].count) || 0,
      openOrders: Number(ordersResult.rows[0].count) || 0,
      paymentsToVerify: Number(verifyResult.rows[0].count) || 0,
      pendingBookings: Number(pendingResult.rows[0].count) || 0,
      lowStock: Number(lowResult.rows[0].count) || 0,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Bookings ---------- */

router.get('/bookings', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)

  try {
    const conditions = []
    const params = []
    if (branchId) {
      params.push(branchId)
      conditions.push(`b.branch_id = $${params.length}`)
    }
    if (req.query.date) {
      params.push(req.query.date)
      conditions.push(`b.booking_date = $${params.length}`)
    }
    if (req.query.status) {
      params.push(req.query.status)
      conditions.push(`b.status = $${params.length}`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const { rows } = await db.query(
      `SELECT b.*, br.name AS branch_name, s.name AS service_name
       FROM bookings b
       LEFT JOIN branches br ON br.id = b.branch_id
       LEFT JOIN services s ON s.id = b.service_id
       ${where}
       ORDER BY b.booking_date DESC, b.booking_time ASC
       LIMIT 200`,
      params
    )
    const data = rows.map((r) => ({
      ...r,
      branches: { name: r.branch_name },
      services: { name: r.service_name },
    }))
    res.json(data)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* Which status a booking may move to, from which: a pending booking is
   confirmed or cancelled; only a confirmed one is completed or a no-show. */
const BOOKING_MOVES = {
  confirmed: ['pending'],
  cancelled: ['pending', 'confirmed'],
  completed: ['confirmed'],
  no_show: ['confirmed'],
}

router.patch('/bookings/:id', async (req, res) => {
  const from = BOOKING_MOVES[req.body?.status]
  if (!from) return res.status(400).json({ error: 'Invalid status' })

  try {
    const params = [req.body.status, Number(req.params.id), from]
    let sql = `UPDATE bookings SET status = $1 WHERE id = $2 AND status = ANY($3)`
    if (req.admin.role !== 'super') {
      params.push(req.admin.branch_id)
      sql += ` AND branch_id = $${params.length}`
    }
    sql += ` RETURNING id, status, branch_id, reference, patient_name, booking_date`
    const { rows } = await db.query(sql, params)
    if (rows.length === 0) {
      const scope = req.admin.role !== 'super' ? ' AND branch_id = $2' : ''
      const { rows: found } = await db.query(
        `SELECT status FROM bookings WHERE id = $1${scope}`,
        req.admin.role !== 'super' ? [Number(req.params.id), req.admin.branch_id] : [Number(req.params.id)]
      )
      if (found.length === 0) return res.status(404).json({ error: 'Booking not found for your branch' })
      return res.status(409).json({ error: `This booking is already ${found[0].status.replace('_', '-')} and can't be changed that way. Refresh the list.` })
    }
    const booking = rows[0]
    await logAfter({
      area: 'booking',
      action: `booking_${booking.status}`,
      actor: req.admin,
      branchId: booking.branch_id,
      targetType: 'booking',
      targetId: booking.id,
      targetLabel: booking.reference,
      details: { patient: booking.patient_name, date: booking.booking_date, from },
    })
    res.json({ id: booking.id, status: booking.status })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Orders ---------- */

router.get('/orders', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)

  try {
    const conditions = []
    const params = []
    if (branchId) {
      params.push(branchId)
      conditions.push(`o.branch_id = $${params.length}`)
    }
    if (req.query.status) {
      params.push(req.query.status)
      conditions.push(`o.status = $${params.length}`)
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''

    const { rows } = await db.query(
      `SELECT o.*, br.name AS branch_name
       FROM orders o
       LEFT JOIN branches br ON br.id = o.branch_id
       ${where}
       ORDER BY o.created_at DESC
       LIMIT 200`,
      params
    )
    const data = rows.map((r) => ({ ...r, branches: { name: r.branch_name } }))
    res.json(data)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.patch('/orders/:id', async (req, res) => {
  const updates = {}
  if (req.body?.status) {
    if (!['placed', 'preparing', 'ready', 'completed', 'cancelled'].includes(req.body.status))
      return res.status(400).json({ error: 'Invalid status' })
    updates.status = req.body.status
  }
  if (req.body?.payment_status) {
    if (!['unpaid', 'for_verification', 'paid'].includes(req.body.payment_status))
      return res.status(400).json({ error: 'Invalid payment status' })
    updates.payment_status = req.body.payment_status
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' })

  try {
    /* Cancelling puts the medicines back on the shelf. Read the order first so
       we know what to return, and only return it if it wasn't already cancelled. */
    let previous = null
    if (updates.status === 'cancelled') {
      const { rows } = await db.query(
        `SELECT id, branch_id, status, items, reference FROM orders WHERE id = $1 LIMIT 1`,
        [Number(req.params.id)]
      )
      previous = rows[0] || null
    }

    const params = []
    const setClauses = []
    for (const [key, value] of Object.entries(updates)) {
      params.push(value)
      setClauses.push(`"${key}" = $${params.length}`)
    }
    params.push(Number(req.params.id))
    let sql = `UPDATE orders SET ${setClauses.join(', ')} WHERE id = $${params.length}`
    if (!isSuper(req)) {
      params.push(req.admin.branch_id)
      sql += ` AND branch_id = $${params.length}`
    }
    sql += ` RETURNING id, status, payment_status, branch_id, reference`

    const { rows } = await db.query(sql, params)
    if (rows.length === 0) return res.status(404).json({ error: 'Order not found for your branch' })
    const { branch_id: orderBranch, reference: orderRef, ...data } = rows[0]
    for (const [field, value] of Object.entries(updates)) {
      await logAfter({
        area: 'pharmacy',
        action: field === 'status' ? `order_${value}` : `payment_${value}`,
        actor: req.admin,
        branchId: orderBranch,
        targetType: 'order',
        targetId: data.id,
        targetLabel: orderRef,
      })
    }

    if (previous && previous.status !== 'cancelled' && Array.isArray(previous.items)) {
      for (const item of previous.items) {
        await db.query(
          `SELECT adjust_stock(
             p_branch_id := $1, p_product_id := $2, p_delta := $3,
             p_reason := $4, p_note := $5, p_order_reference := $6, p_admin_id := $7
           )`,
          [previous.branch_id, item.product_id, Number(item.qty) || 0, 'returned', 'Order cancelled', previous.reference || '', req.admin.id]
        )
      }
    }

    res.json(data)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Branch schedule ---------- */

router.get('/schedule', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })
  try {
    const { rows } = await db.query(`SELECT * FROM branch_schedules WHERE branch_id = $1 ORDER BY weekday`, [branchId])
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.put('/schedule/:weekday', async (req, res) => {
  const branchId = scopedBranchId(req, req.body?.branch_id ? Number(req.body.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })
  const weekday = Number(req.params.weekday)
  const { open_time, close_time, slot_minutes, capacity, is_open } = req.body || {}

  try {
    const { rows } = await db.query(
      `INSERT INTO branch_schedules (branch_id, weekday, open_time, close_time, slot_minutes, capacity, is_open)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (branch_id, weekday)
       DO UPDATE SET open_time = EXCLUDED.open_time, close_time = EXCLUDED.close_time,
                      slot_minutes = EXCLUDED.slot_minutes, capacity = EXCLUDED.capacity, is_open = EXCLUDED.is_open
       RETURNING *`,
      [branchId, weekday, open_time, close_time, slot_minutes, capacity, is_open]
    )
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Branch payment settings (GCash / QRPh) ---------- */

router.get('/branch-settings', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })
  try {
    const { rows } = await db.query(
      `SELECT id, name, address, phone, gcash_number, qr_image_url FROM branches WHERE id = $1 LIMIT 1`,
      [branchId]
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Branch not found' })
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.patch('/branch-settings', async (req, res) => {
  const branchId = scopedBranchId(req, req.body?.branch_id ? Number(req.body.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })
  const { address, phone, gcash_number, qr_image_url } = req.body || {}
  const updates = {}
  if (address !== undefined) updates.address = address
  if (phone !== undefined) updates.phone = phone
  if (gcash_number !== undefined) updates.gcash_number = gcash_number
  if (qr_image_url !== undefined) updates.qr_image_url = qr_image_url

  try {
    if (Object.keys(updates).length === 0) {
      const { rows } = await db.query(`SELECT * FROM branches WHERE id = $1 LIMIT 1`, [branchId])
      return res.json(rows[0])
    }
    const { text, values } = buildUpdate('branches', branchId, updates)
    const { rows } = await db.query(text, values)
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Capacity blocks (per-date booking limits) ---------- */

router.get('/capacity-blocks', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })
  const from = req.query.from || new Date().toISOString().slice(0, 10)
  const to = req.query.to || null

  try {
    const params = [branchId, from]
    let sql = `SELECT * FROM capacity_blocks WHERE branch_id = $1 AND block_date >= $2`
    if (to) {
      params.push(to)
      sql += ` AND block_date <= $${params.length}`
    }
    sql += ` ORDER BY block_date, start_time`

    const { rows: blocks } = await db.query(sql, params)

    const dates = [...new Set(blocks.map((b) => b.block_date))]
    let bookings = []
    if (dates.length > 0) {
      const { rows } = await db.query(
        `SELECT booking_date, booking_time FROM bookings
         WHERE branch_id = $1 AND booking_date = ANY($2) AND status != 'cancelled'`,
        [branchId, dates]
      )
      bookings = rows
    }
    const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
    const withCounts = blocks.map((b) => {
      const booked = bookings.filter(
        (x) =>
          x.booking_date === b.block_date &&
          toMin(x.booking_time) >= toMin(b.start_time) &&
          toMin(x.booking_time) < toMin(b.end_time)
      ).length
      return { ...b, booked, remaining: Math.max(0, b.max_patients - booked) }
    })
    res.json(withCounts)
  } catch (err) {
    if (/capacity_blocks/.test(err.message)) {
      return res.status(503).json({
        error: 'Capacity blocks are not set up yet — run supabase/migration-002-capacity-blocks.sql against your RDS database.',
      })
    }
    res.status(500).json({ error: err.message })
  }
})

router.post('/capacity-blocks', async (req, res) => {
  const branchId = scopedBranchId(req, req.body?.branch_id ? Number(req.body.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })
  const { block_date, start_time, end_time, max_patients, note } = req.body || {}
  if (!block_date || !start_time || !end_time || max_patients === undefined) {
    return res.status(400).json({ error: 'block_date, start_time, end_time, and max_patients are required' })
  }
  if (end_time <= start_time) return res.status(400).json({ error: 'End time must be after start time' })
  const max = Number(max_patients)
  if (!Number.isInteger(max) || max < 0 || max > 500) {
    return res.status(400).json({ error: 'max_patients must be a whole number between 0 and 500' })
  }

  try {
    const { rows } = await db.query(
      `INSERT INTO capacity_blocks (branch_id, block_date, start_time, end_time, max_patients, note)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [branchId, block_date, start_time, end_time, max, note || '']
    )
    res.status(201).json(rows[0])
  } catch (err) {
    if (/capacity_blocks/.test(err.message)) {
      return res.status(503).json({
        error: 'Capacity blocks are not set up yet — run supabase/migration-002-capacity-blocks.sql against your RDS database.',
      })
    }
    res.status(500).json({ error: err.message })
  }
})

router.delete('/capacity-blocks/:id', async (req, res) => {
  try {
    const params = [Number(req.params.id)]
    let sql = `DELETE FROM capacity_blocks WHERE id = $1`
    if (req.admin.role !== 'super') {
      params.push(req.admin.branch_id)
      sql += ` AND branch_id = $${params.length}`
    }
    sql += ` RETURNING id`
    const { rows } = await db.query(sql, params)
    if (rows.length === 0) return res.status(404).json({ error: 'Block not found for your branch' })
    res.json({ deleted: rows[0].id })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ============================================================
   Medicine stock — each branch keeps its own

   manager : decides what this branch carries and stocks it in
   handler : rings up walk-in sales, which takes stock down
   super   : may do either, for any branch
   ============================================================ */

/* ---------- What this branch carries ---------- */

router.get('/inventory', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })

  try {
    const { rows } = await db.query(
      `SELECT bi.id, bi.branch_id, bi.product_id, bi.stock, bi.low_stock_at, bi.is_available, bi.updated_at,
              p.name AS product_name, p.generic_name, p.category, p.price, p.requires_rx, p.is_active
       FROM branch_inventory bi
       LEFT JOIN products p ON p.id = bi.product_id
       WHERE bi.branch_id = $1`,
      [branchId]
    )
    const data = rows
      .map((r) => ({
        ...r,
        products: {
          name: r.product_name,
          generic_name: r.generic_name,
          category: r.category,
          price: r.price,
          requires_rx: r.requires_rx,
          is_active: r.is_active,
        },
        name: r.product_name || '',
      }))
      .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
    res.json(data)
  } catch (err) {
    if (isMissingInventory(err)) return res.status(503).json({ error: INVENTORY_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Stock across the whole network ----------
   This is the referral lookup: "we're out of Losartan — who has it?" */

router.get('/inventory/network', requireManager, async (req, res) => {
  const search = (req.query.q || '').trim()
  const productId = req.query.product_id ? Number(req.query.product_id) : null

  try {
    const params = []
    let sql = `
      SELECT bi.branch_id, bi.product_id, bi.stock,
             br.name AS branch_name, br.city, br.province, br.phone,
             p.name AS product_name, p.generic_name, p.category, p.price
      FROM branch_inventory bi
      LEFT JOIN branches br ON br.id = bi.branch_id
      LEFT JOIN products p ON p.id = bi.product_id
      WHERE bi.stock > 0 AND bi.is_available = true`
    if (productId) {
      params.push(productId)
      sql += ` AND bi.product_id = $${params.length}`
    }

    const { rows } = await db.query(sql, params)

    const term = search.toLowerCase()
    const data = rows
      .filter((r) => !term || `${r.product_name} ${r.generic_name}`.toLowerCase().includes(term))
      .map((r) => ({
        branch_id: r.branch_id,
        product_id: r.product_id,
        stock: r.stock,
        medicine: r.product_name || '',
        generic_name: r.generic_name || '',
        category: r.category || '',
        price: r.price ?? 0,
        branch_name: r.branch_name || '',
        city: r.city || '',
        province: r.province || '',
        phone: r.phone || '',
      }))
      .sort((a, b) => a.medicine.localeCompare(b.medicine) || b.stock - a.stock)

    res.json(data)
  } catch (err) {
    if (isMissingInventory(err)) return res.status(503).json({ error: INVENTORY_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Catalog picker (manager needs it to choose a medicine) ---------- */

router.get('/catalog', requireManager, async (_req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT id, name, generic_name, category, price, requires_rx
       FROM products
       WHERE is_active = true
       ORDER BY name`
    )
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Start carrying a medicine at this branch ----------
   Managers act on their own branch only — the branch comes from their
   token, never the request body. A superadmin may name any branch.
   Stock is never copied from another branch; whoever adds it types in
   the quantity that physically arrived. */

router.post('/inventory', requireManager, async (req, res) => {
  const branchId = scopedBranchId(req, req.body?.branch_id ? Number(req.body.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'branch_id is required' })

  const { product_id, product, opening_stock, low_stock_at } = req.body || {}
  const stock = Number(opening_stock) || 0
  if (!Number.isInteger(stock) || stock < 0 || stock > 1_000_000) {
    return res.status(400).json({ error: 'Opening stock must be a whole number between 0 and 1,000,000' })
  }

  try {
    /* Resolve which catalog medicine this is: an existing one, or a new entry. */
    let productId = product_id ? Number(product_id) : null
    if (!productId) {
      const name = product?.name?.trim()
      if (!name) return res.status(400).json({ error: 'Pick a medicine from the list, or type a new medicine name' })

      /* Reuse a same-named catalog entry so the network stock lookup keeps matching. */
      const { rows: existingRows } = await db.query(`SELECT id FROM products WHERE name ILIKE $1 LIMIT 1`, [name])
      if (existingRows.length > 0) {
        productId = existingRows[0].id
      } else {
        const price = Number(product.price)
        if (!Number.isFinite(price) || price < 0) return res.status(400).json({ error: 'Enter a valid price' })
        const { rows: created } = await db.query(
          `INSERT INTO products (name, generic_name, description, category, price, requires_rx)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [
            name,
            product.generic_name?.trim() || '',
            product.description?.trim() || '',
            product.category?.trim() || 'General',
            price,
            !!product.requires_rx,
          ]
        )
        productId = created[0].id
      }
    }

    /* Start at zero, then move the opening quantity in through adjust_stock so
       the very first delivery shows up in the stock history like any other. */
    let data
    try {
      const { rows } = await db.query(
        `INSERT INTO branch_inventory (branch_id, product_id, stock, low_stock_at)
         VALUES ($1, $2, 0, $3)
         RETURNING id, branch_id, product_id, stock, low_stock_at, is_available`,
        [branchId, productId, Number.isInteger(Number(low_stock_at)) ? Number(low_stock_at) : 10]
      )
      data = rows[0]
    } catch (insertErr) {
      if (insertErr.code === '23505') {
        return res.status(409).json({ error: 'This branch already carries that medicine — use Stock in to add more.' })
      }
      throw insertErr
    }

    const { rows: prodRows } = await db.query(`SELECT name, category, price FROM products WHERE id = $1 LIMIT 1`, [productId])
    data.products = prodRows[0] || {}

    if (stock > 0) {
      try {
        await db.query(
          `SELECT adjust_stock(
             p_branch_id := $1, p_product_id := $2, p_delta := $3,
             p_reason := $4, p_note := $5, p_order_reference := $6, p_admin_id := $7
           )`,
          [branchId, productId, stock, 'stock_in', 'Opening stock', '', req.admin.id]
        )
      } catch (moveErr) {
        return res.status(500).json({
          error: `Medicine added, but the opening stock of ${stock} did not save (${moveErr.message}). Use Stock in to set it.`,
        })
      }
    }

    await logAfter({
      area: 'pharmacy',
      action: 'medicine_added',
      actor: req.admin,
      branchId,
      targetType: 'inventory',
      targetId: data.id,
      targetLabel: data.products?.name || '',
      details: { opening_stock: stock, low_stock_at: data.low_stock_at },
    })
    res.status(201).json({ ...data, stock })
  } catch (err) {
    if (isMissingInventory(err)) return res.status(503).json({ error: INVENTORY_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Availability / low-stock threshold ---------- */

router.patch('/inventory/:id', requireManager, async (req, res) => {
  const updates = {}
  if (req.body?.is_available !== undefined) updates.is_available = !!req.body.is_available
  if (req.body?.low_stock_at !== undefined) {
    const n = Number(req.body.low_stock_at)
    if (!Number.isInteger(n) || n < 0) return res.status(400).json({ error: 'Low-stock alert must be a whole number' })
    updates.low_stock_at = n
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' })

  try {
    const params = []
    const setClauses = []
    for (const [key, value] of Object.entries(updates)) {
      params.push(value)
      setClauses.push(`"${key}" = $${params.length}`)
    }
    params.push(Number(req.params.id))
    let sql = `UPDATE branch_inventory SET ${setClauses.join(', ')} WHERE id = $${params.length}`
    if (!isSuper(req)) {
      params.push(req.admin.branch_id)
      sql += ` AND branch_id = $${params.length}`
    }
    sql += ` RETURNING id, stock, low_stock_at, is_available, branch_id, product_id`

    const { rows } = await db.query(sql, params)
    if (rows.length === 0) return res.status(404).json({ error: 'Medicine not found in your branch inventory' })
    const { branch_id: invBranch, product_id: productId, ...item } = rows[0]
    const { rows: named } = await db.query('SELECT name FROM products WHERE id = $1', [productId])
    await logAfter({
      area: 'pharmacy',
      action: 'medicine_settings_changed',
      actor: req.admin,
      branchId: invBranch,
      targetType: 'inventory',
      targetId: item.id,
      targetLabel: named[0]?.name || '',
      details: updates,
    })
    res.json(item)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Move stock ----------
   Handlers ring up face-to-face sales, so they may only take stock DOWN.
   Anything that puts stock in is the manager's call. */

const STOCK_REASONS = ['stock_in', 'walkin_sale', 'adjustment', 'expired', 'damaged', 'returned']

router.post('/inventory/:id/adjust', async (req, res) => {
  const delta = Number(req.body?.delta)
  if (!Number.isInteger(delta) || delta === 0) {
    return res.status(400).json({ error: 'Enter a whole number of units to add or remove' })
  }
  if (Math.abs(delta) > 1_000_000) return res.status(400).json({ error: 'That quantity is too large' })

  const reason = STOCK_REASONS.includes(req.body?.reason) ? req.body.reason : 'adjustment'
  if (req.admin.role === 'handler' && delta > 0) {
    return res.status(403).json({ error: 'Only the branch manager can stock medicines in. Handlers record sales and losses.' })
  }

  try {
    /* Confirm the row belongs to the caller's branch before touching stock. */
    const { rows } = await db.query(
      `SELECT bi.id, bi.branch_id, bi.product_id, p.name AS product_name
       FROM branch_inventory bi
       LEFT JOIN products p ON p.id = bi.product_id
       WHERE bi.id = $1
       LIMIT 1`,
      [Number(req.params.id)]
    )
    const row = rows[0] || null
    if (!row) return res.status(404).json({ error: 'Medicine not found in your branch inventory' })
    if (!isSuper(req) && row.branch_id !== req.admin.branch_id) {
      return res.status(403).json({ error: 'You can only change stock at your own branch' })
    }

    let stockAfter
    try {
      const result = await db.query(
        `SELECT adjust_stock(
           p_branch_id := $1, p_product_id := $2, p_delta := $3,
           p_reason := $4, p_note := $5, p_order_reference := $6, p_admin_id := $7
         ) AS stock_after`,
        [row.branch_id, row.product_id, delta, reason, (req.body?.note || '').slice(0, 200), '', req.admin.id]
      )
      stockAfter = result.rows[0].stock_after
    } catch (error) {
      if (/INSUFFICIENT_STOCK/.test(error.message)) {
        return res.status(409).json({ error: `Not enough ${row.product_name || 'stock'} left at this branch.` })
      }
      if (isMissingInventory(error)) return res.status(503).json({ error: INVENTORY_MIGRATION_HINT })
      return res.status(500).json({ error: error.message })
    }

    res.json({ id: row.id, stock: stockAfter })
  } catch (err) {
    if (isMissingInventory(err)) return res.status(503).json({ error: INVENTORY_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Stock history ---------- */

/* ---------- Inventory report (managers and corporate) ----------
   For one branch and a range of Philippine calendar days, per medicine per
   day: each day's beginning balance, what came in and went out, and the
   ending balance (the next day's beginning). Balances are worked back
   from today's stock using the movement log, so they are right even for
   past periods. The arithmetic is in ../inventoryReport.js. */
router.get('/reports/inventory', requireManager, async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)
  if (!branchId) return res.status(400).json({ error: 'Choose a branch for the report.' })

  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  const { from, to } = req.query
  if (!isDay(from) || !isDay(to) || from > to) {
    return res.status(400).json({ error: 'Pick a valid date range for the report.' })
  }

  /* One row per medicine per day: a quarter is the longest period offered. */
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 92) {
    return res.status(400).json({ error: 'A report can cover at most one quarter.' })
  }

  try {
    const bounds = `SELECT ($2::date)::timestamp AT TIME ZONE 'Asia/Manila'     AS start_at,
                           ($3::date + 1)::timestamp AT TIME ZONE 'Asia/Manila' AS end_at`
    /* Each medicine's stock at the end of the period: today's stock less what changed since. */
    const products = db.query(
      `WITH b AS (${bounds})
       SELECT p.id AS product_id, p.name, p.generic_name, p.category, p.price,
              bi.stock - COALESCE((SELECT SUM(sm.delta) FROM stock_movements sm
                                   WHERE sm.branch_id = $1 AND sm.product_id = bi.product_id
                                     AND sm.created_at >= b.end_at), 0) AS closing
       FROM branch_inventory bi
       JOIN products p ON p.id = bi.product_id
       CROSS JOIN b
       WHERE bi.branch_id = $1
       ORDER BY p.category NULLS LAST, p.name`,
      [branchId, from, to]
    )
    /* What moved inside the period, added up per medicine, Philippine day and reason. */
    const movements = db.query(
      `WITH b AS (${bounds})
       SELECT sm.product_id, sm.reason, SUM(sm.delta) AS delta,
              to_char((sm.created_at AT TIME ZONE 'Asia/Manila')::date, 'YYYY-MM-DD') AS day
       FROM stock_movements sm CROSS JOIN b
       WHERE sm.branch_id = $1 AND sm.created_at >= b.start_at AND sm.created_at < b.end_at
       GROUP BY sm.product_id, sm.reason, day`,
      [branchId, from, to]
    )
    const branch = db.query('SELECT name FROM branches WHERE id = $1', [branchId])
    const [p, m, br] = await Promise.all([products, movements, branch])
    const rows = buildDailyRows(p.rows, m.rows, from, to)
    res.json({ branch: { id: branchId, name: br.rows[0]?.name || '' }, from, to, rows })
  } catch (err) {
    if (isMissingInventory(err)) return res.status(503).json({ error: INVENTORY_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

router.get('/stock-movements', async (req, res) => {
  const branchId = scopedBranchId(req, req.query.branch_id ? Number(req.query.branch_id) : null)

  try {
    const params = []
    let sql = `
      SELECT sm.id, sm.delta, sm.stock_after, sm.reason, sm.note, sm.order_reference, sm.created_at,
             p.name AS product_name, a.display_name AS admin_display_name
      FROM stock_movements sm
      LEFT JOIN products p ON p.id = sm.product_id
      LEFT JOIN admins a ON a.id = sm.admin_id
    `
    const where = []
    if (branchId) {
      params.push(branchId)
      where.push(`sm.branch_id = $${params.length}`)
    }
    /* Optional date range, as Philippine calendar days (YYYY-MM-DD), both ends included. */
    const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    const { from, to } = req.query
    if (isDay(from)) {
      params.push(from)
      where.push(`sm.created_at >= ($${params.length}::date)::timestamp AT TIME ZONE 'Asia/Manila'`)
    }
    if (isDay(to)) {
      params.push(to)
      where.push(`sm.created_at < ($${params.length}::date + 1)::timestamp AT TIME ZONE 'Asia/Manila'`)
    }
    if (where.length) sql += ` WHERE ${where.join(' AND ')}`
    /* The latest 100 by default; a chosen range gets up to 500 so a month fits. */
    sql += ` ORDER BY sm.created_at DESC LIMIT ${isDay(from) || isDay(to) ? 500 : 100}`

    const { rows } = await db.query(sql, params)
    const data = rows.map((r) => ({
      ...r,
      products: { name: r.product_name },
      admins: { display_name: r.admin_display_name },
    }))
    res.json(data)
  } catch (err) {
    if (isMissingInventory(err)) return res.status(503).json({ error: INVENTORY_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

/* ============================================================
   Corporate (super admin) only below
   ============================================================ */

router.use(requireSuper)

/* ---------- Announcements CRUD (superadmin) ---------- */

const ANN_MIGRATION_HINT =
  'Announcements are not set up yet — run supabase/migration-003-announcements.sql against your RDS database.'

router.get('/announcements', async (_req, res) => {
  try {
    const { rows } = await db.query(`SELECT * FROM announcements ORDER BY is_pinned DESC, published_at DESC`)
    res.json(rows)
  } catch (err) {
    if (/announcements/.test(err.message)) return res.status(503).json({ error: ANN_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

router.post('/announcements', async (req, res) => {
  const { title, body, category, is_published, is_pinned } = req.body || {}
  if (!title?.trim()) return res.status(400).json({ error: 'Title is required' })
  const cat = ['news', 'hiring', 'advisory'].includes(category) ? category : 'news'

  try {
    if (is_pinned) {
      await db.query(`UPDATE announcements SET is_pinned = false WHERE is_pinned = true`)
    }

    const { rows } = await db.query(
      `INSERT INTO announcements (title, body, category, is_published, is_pinned)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [title.trim(), body || '', cat, is_published !== false, !!is_pinned]
    )
    res.status(201).json(rows[0])
  } catch (err) {
    if (/announcements/.test(err.message)) return res.status(503).json({ error: ANN_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

router.patch('/announcements/:id', async (req, res) => {
  const updates = {}
  if (req.body?.title !== undefined) updates.title = String(req.body.title).trim()
  if (req.body?.body !== undefined) updates.body = req.body.body
  if (req.body?.category !== undefined && ['news', 'hiring', 'advisory'].includes(req.body.category))
    updates.category = req.body.category
  if (req.body?.is_published !== undefined) updates.is_published = !!req.body.is_published
  if (req.body?.is_pinned !== undefined) updates.is_pinned = !!req.body.is_pinned
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' })

  try {
    if (updates.is_pinned === true) {
      await db.query(`UPDATE announcements SET is_pinned = false WHERE is_pinned = true`)
    }

    const { text, values } = buildUpdate('announcements', Number(req.params.id), updates)
    const { rows } = await db.query(text, values)
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.delete('/announcements/:id', async (req, res) => {
  try {
    const { rows } = await db.query(`DELETE FROM announcements WHERE id = $1 RETURNING id`, [Number(req.params.id)])
    if (rows.length === 0) return res.status(404).json({ error: 'Announcement not found' })
    res.json({ deleted: rows[0].id })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Contact form inquiries (superadmin) ---------- */

const INQ_MIGRATION_HINT =
  'Inquiries are not set up yet — run supabase/migration-005-inquiries.sql against your RDS database.'

router.get('/inquiries', async (_req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM inquiries ORDER BY (status = 'new') DESC, created_at DESC LIMIT 500`
    )
    res.json(rows)
  } catch (err) {
    if (/inquiries/.test(err.message)) return res.status(503).json({ error: INQ_MIGRATION_HINT })
    res.status(500).json({ error: err.message })
  }
})

router.patch('/inquiries/:id', async (req, res) => {
  const status = req.body?.status
  if (!['new', 'handled'].includes(status)) return res.status(400).json({ error: 'Status must be new or handled' })
  try {
    const { rows } = await db.query(
      `UPDATE inquiries
          SET status = $1,
              handled_at = CASE WHEN $1 = 'handled' THEN now() ELSE NULL END
        WHERE id = $2
        RETURNING *`,
      [status, Number(req.params.id)]
    )
    if (rows.length === 0) return res.status(404).json({ error: 'Inquiry not found' })
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.delete('/inquiries/:id', async (req, res) => {
  try {
    const { rows } = await db.query(`DELETE FROM inquiries WHERE id = $1 RETURNING id`, [Number(req.params.id)])
    if (rows.length === 0) return res.status(404).json({ error: 'Inquiry not found' })
    res.json({ deleted: rows[0].id })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Branches CRUD ---------- */

router.get('/branches', async (_req, res) => {
  try {
    const { rows } = await db.query(`SELECT * FROM branches ORDER BY area, name`)
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

const BRANCH_FIELDS = [
  'name', 'target_client', 'engagement', 'area', 'province', 'city',
  'address', 'phone', 'is_active', 'gcash_number', 'qr_image_url',
]

/* Copy only the columns we mean to expose, and turn the pasted Google Maps
   embed into a checked URL plus coordinates (see server/src/maps.js). */
function branchPayload(body) {
  const payload = {}
  for (const field of BRANCH_FIELDS) {
    if (body?.[field] !== undefined) payload[field] = body[field]
  }
  if (body?.map_embed !== undefined) {
    Object.assign(payload, parseMapEmbed(body.map_embed))
  }
  return payload
}

router.post('/branches', async (req, res) => {
  let payload
  try {
    payload = branchPayload(req.body)
  } catch (e) {
    return res.status(e.status || 400).json({ error: e.message })
  }
  if (!payload.name?.trim()) return res.status(400).json({ error: 'Branch name is required' })

  try {
    const { text, values } = buildInsert('branches', payload)
    const { rows } = await db.query(text, values)
    const data = rows[0]

    // give the new branch a default Mon-Sat schedule
    const scheduleRows = [0, 1, 2, 3, 4, 5, 6].map((weekday) => [data.id, weekday, weekday !== 0])
    const valuesSql = scheduleRows.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`).join(', ')
    const flatParams = scheduleRows.flat()
    await db.query(`INSERT INTO branch_schedules (branch_id, weekday, is_open) VALUES ${valuesSql}`, flatParams)

    res.status(201).json(data)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.patch('/branches/:id', async (req, res) => {
  let payload
  try {
    payload = branchPayload(req.body)
  } catch (e) {
    return res.status(e.status || 400).json({ error: e.message })
  }
  if (Object.keys(payload).length === 0) return res.status(400).json({ error: 'Nothing to update' })

  try {
    const { text, values } = buildUpdate('branches', Number(req.params.id), payload)
    const { rows } = await db.query(text, values)
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Services CRUD ---------- */

router.get('/services', async (_req, res) => {
  try {
    const { rows } = await db.query(`SELECT * FROM services ORDER BY sort_order`)
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/services', async (req, res) => {
  try {
    const { text, values } = buildInsert('services', req.body || {})
    const { rows } = await db.query(text, values)
    res.status(201).json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.patch('/services/:id', async (req, res) => {
  try {
    const { text, values } = buildUpdate('services', Number(req.params.id), req.body || {})
    const { rows } = await db.query(text, values)
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Products CRUD ---------- */

router.get('/products', async (_req, res) => {
  try {
    const { rows } = await db.query(`SELECT * FROM products ORDER BY category, name`)
    res.json(rows)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/products', async (req, res) => {
  try {
    const { text, values } = buildInsert('products', req.body || {})
    const { rows } = await db.query(text, values)
    res.status(201).json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.patch('/products/:id', async (req, res) => {
  try {
    const { text, values } = buildUpdate('products', Number(req.params.id), req.body || {})
    const { rows } = await db.query(text, values)
    res.json(rows[0])
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* ---------- Staff accounts (corporate only) ----------
   Following the RMIS way: the name in parts, checked here on the server;
   role and branch can be changed; a reset gives a temporary password shown
   once to the corporate admin, which the person replaces at next sign-in;
   locked accounts are unlocked here; accounts are disabled, never deleted.
   Every change is saved together with its Staff log entry, or not at all. */

const ACCOUNT_COLUMNS = `a.id, a.username, a.display_name, a.role, a.branch_id, a.is_active, a.created_at,
  a.first_name, a.middle_initial, a.last_name, a.suffix, a.locked_at, a.failed_logins, a.must_change_password,
  b.name AS branch_name`

const OLD_ACCOUNT_COLUMNS = `a.id, a.username, a.display_name, a.role, a.branch_id, a.is_active, a.created_at,
  b.name AS branch_name`

const accountLabel = (a) => a.display_name || a.username

/* Runs fn(client) in one transaction; account changes and their log entry save together. */
async function inAccountTransaction(res, fn) {
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    if (err.code === '42703') {
      res.status(503).json({ error: ACCOUNTS_MIGRATION_HINT })
      return undefined
    }
    throw err
  } finally {
    client.release()
  }
}

async function loadAccount(client, id) {
  const { rows } = await client.query(
    `SELECT ${ACCOUNT_COLUMNS} FROM admins a LEFT JOIN branches b ON b.id = a.branch_id WHERE a.id = $1`,
    [id]
  )
  return rows[0] || null
}

router.get('/admins', async (_req, res) => {
  const list = (cols) =>
    db.query(`SELECT ${cols} FROM admins a LEFT JOIN branches b ON b.id = a.branch_id ORDER BY a.role, a.username`)
  try {
    let result
    let ready = true
    try {
      result = await list(ACCOUNT_COLUMNS)
    } catch (err) {
      if (err.code !== '42703') throw err
      result = await list(OLD_ACCOUNT_COLUMNS)
      ready = false
    }
    res.set('X-Accounts-Ready', ready ? '1' : '0')
    res.json(result.rows.map((r) => ({ ...r, branches: { name: r.branch_name } })))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/admins', async (req, res) => {
  const checked = validateNewAccount(req.body)
  if (checked.error) return res.status(400).json({ error: checked.error })
  const v = checked.value

  try {
    const created = await inAccountTransaction(res, async (client) => {
      const { rows } = await client.query(
        `INSERT INTO admins (username, password_hash, display_name, role, branch_id,
                             first_name, middle_initial, last_name, suffix)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [v.username, bcrypt.hashSync(v.password, 10), v.display_name, v.role, v.branch_id,
         v.first_name, v.middle_initial, v.last_name, v.suffix]
      )
      const account = await loadAccount(client, rows[0].id)
      await logActivity(client, {
        area: 'staff',
        action: 'account_created',
        actor: req.admin,
        branchId: account.branch_id,
        targetType: 'admin',
        targetId: account.id,
        targetLabel: accountLabel(account),
        details: { username: account.username, role: account.role, branch: account.branch_name || null },
      })
      return account
    })
    if (created) res.status(201).json(created)
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'That username is already taken.' })
    if (err.code === '23503') return res.status(400).json({ error: 'That branch does not exist.' })
    res.status(500).json({ error: err.message })
  }
})

/* Edit the name, role or branch. */
router.patch('/admins/:id', async (req, res) => {
  const id = Number(req.params.id)
  try {
    const result = await inAccountTransaction(res, async (client) => {
      const current = await loadAccount(client, id)
      if (!current) return { status: 404, error: 'Account not found.' }
      const checked = validateAccountUpdate(req.body, current)
      if (checked.error) return { status: 400, error: checked.error }
      const changes = checked.value
      if (id === req.admin.id && changes.role && changes.role !== 'super') {
        return { status: 400, error: 'You cannot take away your own corporate admin role.' }
      }

      const { text, values } = buildUpdate('admins', id, changes, 'id')
      await client.query(text, values)
      const updated = await loadAccount(client, id)

      /* One log entry per kind of change, with what it was and what it is now. */
      const entries = []
      if (changes.display_name !== undefined && changes.display_name !== current.display_name) {
        entries.push(['name_changed', { from: current.display_name, to: updated.display_name }])
      }
      if (changes.role !== undefined) entries.push(['role_changed', { from: current.role, to: updated.role }])
      if (changes.branch_id !== undefined) {
        entries.push(['branch_changed', { from: current.branch_name || null, to: updated.branch_name || null }])
      }
      for (const [action, details] of entries) {
        await logActivity(client, {
          area: 'staff',
          action,
          actor: req.admin,
          branchId: updated.branch_id ?? current.branch_id,
          targetType: 'admin',
          targetId: id,
          targetLabel: accountLabel(updated),
          details,
        })
      }
      return { account: updated }
    })
    if (!result) return
    if (result.error) return res.status(result.status).json({ error: result.error })
    res.json(result.account)
  } catch (err) {
    if (err.code === '23503') return res.status(400).json({ error: 'That branch does not exist.' })
    res.status(500).json({ error: err.message })
  }
})

/* Reset password: a new temporary one, shown once in the response and never stored or logged in plain text. */
router.post('/admins/:id/reset-password', async (req, res) => {
  const id = Number(req.params.id)
  try {
    const temp = generateTempPassword()
    const result = await inAccountTransaction(res, async (client) => {
      const current = await loadAccount(client, id)
      if (!current) return { status: 404, error: 'Account not found.' }
      if (id === req.admin.id) return { status: 400, error: 'Change your own password from your account menu instead.' }
      await client.query(
        `UPDATE admins SET password_hash = $1, must_change_password = true, failed_logins = 0, locked_at = NULL WHERE id = $2`,
        [bcrypt.hashSync(temp, 10), id]
      )
      await logActivity(client, {
        area: 'staff',
        action: 'password_reset',
        actor: req.admin,
        branchId: current.branch_id,
        targetType: 'admin',
        targetId: id,
        targetLabel: accountLabel(current),
        details: current.locked_at ? { also_unlocked: true } : {},
      })
      return { account: await loadAccount(client, id) }
    })
    if (!result) return
    if (result.error) return res.status(result.status).json({ error: result.error })
    res.json({ account: result.account, temporary_password: temp })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.post('/admins/:id/unlock', async (req, res) => {
  const id = Number(req.params.id)
  try {
    const result = await inAccountTransaction(res, async (client) => {
      const current = await loadAccount(client, id)
      if (!current) return { status: 404, error: 'Account not found.' }
      if (!current.locked_at) return { status: 409, error: 'This account is not locked.' }
      await client.query(`UPDATE admins SET failed_logins = 0, locked_at = NULL WHERE id = $1`, [id])
      await logActivity(client, {
        area: 'staff',
        action: 'account_unlocked',
        actor: req.admin,
        branchId: current.branch_id,
        targetType: 'admin',
        targetId: id,
        targetLabel: accountLabel(current),
      })
      return { account: await loadAccount(client, id) }
    })
    if (!result) return
    if (result.error) return res.status(result.status).json({ error: result.error })
    res.json(result.account)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

/* Disable or re-enable. Nothing is deleted; a disabled account cannot sign in. */
router.post('/admins/:id/status', async (req, res) => {
  const id = Number(req.params.id)
  const active = req.body?.is_active
  if (typeof active !== 'boolean') return res.status(400).json({ error: 'Say whether the account should be active.' })
  if (id === req.admin.id && !active) return res.status(400).json({ error: 'You cannot disable your own account.' })
  try {
    const result = await inAccountTransaction(res, async (client) => {
      const current = await loadAccount(client, id)
      if (!current) return { status: 404, error: 'Account not found.' }
      if (current.is_active === active) return { account: current }
      await client.query(`UPDATE admins SET is_active = $1 WHERE id = $2`, [active, id])
      await logActivity(client, {
        area: 'staff',
        action: active ? 'account_enabled' : 'account_disabled',
        actor: req.admin,
        branchId: current.branch_id,
        targetType: 'admin',
        targetId: id,
        targetLabel: accountLabel(current),
      })
      return { account: await loadAccount(client, id) }
    })
    if (!result) return
    if (result.error) return res.status(result.status).json({ error: result.error })
    res.json(result.account)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

export default router
