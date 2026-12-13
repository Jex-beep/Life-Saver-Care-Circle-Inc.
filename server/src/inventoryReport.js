/* The inventory report, per medicine per day: for every medicine and every
   Philippine calendar day in the period, the stock it began the day with,
   what came in, what went out, and the stock it ended the day with.
   Each day's ending balance is the next day's beginning balance.

   Pure (no database), so the arithmetic can be checked on its own. */

const addDay = (day) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/* Every YYYY-MM-DD from `from` to `to`, both included. */
export function daysBetween(from, to) {
  const days = []
  for (let day = from; day <= to; day = addDay(day)) days.push(day)
  return days
}

/* How each stock-history reason counts in the report. */
const BUCKET = {
  stock_in: 'additional',
  returned: 'additional',
  walkin_sale: 'sold',
  online_order: 'sold',
  expired: 'written_off',
  damaged: 'written_off',
  adjustment: 'corrections',
}

/**
 * products: [{ product_id, name, generic_name, category, price, closing }]
 *   closing = stock at the end of the period's last day
 * movements: [{ product_id, day, reason, delta }]  (inside the period only)
 * Returns one row per medicine per day, medicines in the order given.
 * Medicines with no stock and no movement in the whole period are left out.
 */
export function buildDailyRows(products, movements, from, to) {
  const days = daysBetween(from, to)
  const byKey = new Map()
  for (const m of movements) {
    const key = `${m.product_id}|${m.day}`
    const entry = byKey.get(key) || { additional: 0, sold: 0, written_off: 0, corrections: 0, net: 0 }
    const delta = Number(m.delta) || 0
    const bucket = BUCKET[m.reason] || 'corrections'
    /* Sales and write-offs are stored as negative changes; the report shows them as positive amounts. */
    entry[bucket] += bucket === 'sold' || bucket === 'written_off' ? -delta : delta
    entry.net += delta
    byKey.set(key, entry)
  }

  const rows = []
  for (const p of products) {
    const perDay = days.map((day) => byKey.get(`${p.product_id}|${day}`))
    const moved = perDay.some(Boolean)
    if (!moved && Number(p.closing) === 0) continue

    /* Work backwards from the period's closing stock to each day's balance. */
    const block = []
    let balance = Number(p.closing) || 0
    for (let i = days.length - 1; i >= 0; i--) {
      const m = perDay[i] || { additional: 0, sold: 0, written_off: 0, corrections: 0, net: 0 }
      const beginning = balance - m.net
      block.unshift({
        product_id: p.product_id,
        name: p.name,
        generic_name: p.generic_name,
        category: p.category,
        price: Number(p.price) || 0,
        day: days[i],
        beginning,
        additional: m.additional,
        sold: m.sold,
        written_off: m.written_off,
        corrections: m.corrections,
        balance,
      })
      balance = beginning
    }
    rows.push(...block)
  }
  return rows
}
