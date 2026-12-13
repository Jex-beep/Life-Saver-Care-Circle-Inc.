/**
 * The inventory report's layout: its title, look, the columns in order and
 * how each value is written. The page, the CSV, the Excel file and the PDF
 * all read this one file, so the company's final report template can
 * replace the default below without touching anything else.
 *
 * Layout: per medicine per date. Each medicine gets its own block with one
 * row for every day in the period, and each day's Balance is the next day's
 * Beginning Balance:
 *
 *   Beginning Balance + Additional − Sold − Expired/Damaged ± Adjustments = Balance
 */

export const REPORT_TITLE = 'Inventory Report'

/* The Lifesaver look for the page and the PDF (Excel uses the colours too). */
export const REPORT_BRAND = {
  company: 'Life Saver Care Circle Inc.',
  logo: '/rectangle-type-logo.png',
  /* Brand orange (the site's --warm) and its pale tint, plus the ink colour. */
  primary: '#D63E18',
  tint: '#FFF1EC',
  ink: '#1F2333',
  font: '"Figtree", "Noto Sans", system-ui, sans-serif',
  /* Google Fonts address for the PDF, which is printed from its own page. */
  fontHref: 'https://fonts.googleapis.com/css2?family=Figtree:wght@500;700;800&family=Noto+Sans:wght@400;600&display=swap',
}

/* false = the medicine's name only on the first row of its block, as in the sample template. */
export const NAME_ON_EVERY_ROW = false

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/* type: 'date' | 'text' | 'number' | 'money'. Dates, numbers and money stay real values in Excel. */
export const REPORT_COLUMNS = [
  { key: 'day', label: 'Date', type: 'date' },
  { key: 'name', label: 'Medicine', type: 'text' },
  { key: 'beginning', label: 'Beginning Balance', type: 'number' },
  { key: 'additional', label: 'Additional', type: 'number' },
  { key: 'sold', label: 'Sold', type: 'number' },
  { key: 'written_off', label: 'Expired / Damaged', type: 'number' },
  { key: 'corrections', label: 'Adjustments', type: 'number' },
  { key: 'balance', label: 'Balance', type: 'number' },
]

/* Marks the first row of each medicine's block, and works out values the columns can use. */
export function withDerived(rows) {
  let blockNo = 0
  return rows.map((row, i) => {
    const blockStart = i === 0 || rows[i - 1].product_id !== row.product_id
    if (blockStart) blockNo += 1
    return { ...row, blockStart, blockNo, sales_value: Number(row.sold || 0) * Number(row.price || 0) }
  })
}

/* The value a cell shows: the medicine's name can be left blank after its first row. */
export function cellValue(row, column) {
  if (column.key === 'name' && !NAME_ON_EVERY_ROW && !row.blockStart) return ''
  return row[column.key]
}

/* The summary lines shown above the table and at the top of each download. */
export function reportSummary(rows) {
  const sum = (key) => rows.reduce((total, r) => total + Number(r[key] || 0), 0)
  return [
    { label: 'Medicines', value: rows.filter((r) => r.blockStart).length },
    { label: 'Units added', value: sum('additional') },
    { label: 'Units sold', value: sum('sold') },
    { label: 'Expired or damaged', value: sum('written_off') },
    { label: 'Sales value', value: peso(sum('sales_value')) },
  ]
}

/* 2026-12-14 -> "14-Dec-2026", the sample template's style. */
export function formatDay(day) {
  if (!day) return ''
  const d = new Date(`${day}T00:00:00Z`)
  return `${String(d.getUTCDate()).padStart(2, '0')}-${d.toLocaleString('en-PH', { month: 'short', timeZone: 'UTC' })}-${d.getUTCFullYear()}`
}

export function formatCell(value, type) {
  if (type === 'date') return formatDay(value)
  if (type === 'money') return peso(value)
  if (type === 'number') return Number(value || 0).toLocaleString('en-PH')
  return value ?? ''
}
