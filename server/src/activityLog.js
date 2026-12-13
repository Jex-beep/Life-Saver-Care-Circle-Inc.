import { db } from './db.js'

/* The activity logs (migration 009): Booking, Pharmacy and Staff.

   Writing: logActivity() adds one record. Pass the same client as the
   change when the two must be saved together (account changes do); other
   callers log right after the change. Never pass a password in `details`.
   Before migration 009 has run the table is missing: logging is skipped
   (with one warning) and never breaks the change itself.

   Reading: listActivity() returns one window, newest first. The Pharmacy
   window also reads the stock history (stock_movements), which already
   records every stock change with who made it. */

export const AREAS = ['booking', 'pharmacy', 'staff']

const isMissing = (err) => err?.code === '42P01' || err?.code === '42703'
let warned = false

export async function logActivity(client, { area, action, actor, branchId = null, targetType = '', targetId = null, targetLabel = '', details = {} }) {
  try {
    await (client || db).query(
      `INSERT INTO activity_log (area, action, actor_id, actor_name, branch_id, target_type, target_id, target_label, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        area,
        action,
        actor?.id ?? null,
        actor ? actor.display_name || actor.username || '' : 'System',
        branchId,
        targetType,
        targetId,
        String(targetLabel || '').slice(0, 200),
        JSON.stringify(details || {}),
      ]
    )
  } catch (err) {
    if (!isMissing(err)) throw err
    if (!warned) {
      warned = true
      console.warn('[activity-log] activity_log table missing: run migration 009. Changes still save; they are not logged.')
    }
  }
}

/* Same as logActivity, but a failure is only reported, never thrown: for
   logging after a change that has already been saved. */
export async function logAfter(entry) {
  try {
    await logActivity(null, entry)
  } catch (err) {
    console.error('[activity-log]', err.message)
  }
}

const STOCK_ROWS = `
  SELECT 'mv-' || sm.id AS id, sm.created_at AS occurred_at, 'pharmacy' AS area,
         'stock_' || sm.reason AS action, sm.admin_id AS actor_id, COALESCE(a.display_name, '') AS actor_name,
         sm.branch_id, 'inventory' AS target_type, sm.product_id AS target_id, COALESCE(p.name, '') AS target_label,
         jsonb_build_object('delta', sm.delta, 'stock_after', sm.stock_after, 'note', sm.note,
                            'order_reference', sm.order_reference) AS details
  FROM stock_movements sm
  LEFT JOIN admins a ON a.id = sm.admin_id
  LEFT JOIN products p ON p.id = sm.product_id`

const LOG_ROWS = `
  SELECT 'log-' || l.id AS id, l.occurred_at, l.area, l.action, l.actor_id, l.actor_name,
         l.branch_id, l.target_type, l.target_id, l.target_label, l.details
  FROM activity_log l
  WHERE l.area = $1`

/* filters: area; branchId (null = every branch, corporate only); from/to as
   YYYY-MM-DD Philippine days, both included; q matches the person, the
   booking/order/medicine/account, or the action. */
export async function listActivity({ area, branchId, from, to, q, limit = 300 }) {
  const run = async (withLog) => {
    const params = [area]
    const where = []
    if (branchId) {
      params.push(branchId)
      where.push(`e.branch_id = $${params.length}`)
    }
    if (from) {
      params.push(from)
      where.push(`e.occurred_at >= ($${params.length}::date)::timestamp AT TIME ZONE 'Asia/Manila'`)
    }
    if (to) {
      params.push(to)
      where.push(`e.occurred_at < ($${params.length}::date + 1)::timestamp AT TIME ZONE 'Asia/Manila'`)
    }
    if (q) {
      params.push(`%${q}%`)
      const n = params.length
      where.push(`(e.actor_name ILIKE $${n} OR e.target_label ILIKE $${n} OR e.action ILIKE $${n})`)
    }
    params.push(limit)
    const sources = [withLog && LOG_ROWS, area === 'pharmacy' && STOCK_ROWS].filter(Boolean)
    const { rows } = await db.query(
      `WITH e AS (${sources.join(' UNION ALL ')})
       SELECT e.*, b.name AS branch_name
       FROM e LEFT JOIN branches b ON b.id = e.branch_id
       WHERE $1::text IS NOT NULL ${where.length ? `AND ${where.join(' AND ')}` : ''}
       ORDER BY e.occurred_at DESC, e.id DESC
       LIMIT $${params.length}`,
      params
    )
    return rows
  }

  try {
    return { rows: await run(true), logReady: true }
  } catch (err) {
    if (!isMissing(err)) throw err
    /* Before migration 009: the Pharmacy window can still show the stock history. */
    return { rows: area === 'pharmacy' ? await run(false) : [], logReady: false }
  }
}
