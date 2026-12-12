/**
 * The inventory report's layout: its title, the columns in order and how
 * each value is written. The page, the CSV, the Excel file and the PDF all
 * read this one file, so the company's own report template can replace
 * the default below without touching anything else.
 */

export const REPORT_TITLE = 'Inventory Report'

const peso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/* type: 'text' | 'number' | 'money'. Money and numbers stay numbers in Excel. */
export const REPORT_COLUMNS = [
  { key: 'name', label: 'Medicine', type: 'text' },
  { key: 'generic_name', label: 'Generic name', type: 'text' },
  { key: 'category', label: 'Category', type: 'text' },
  { key: 'price', label: 'Price', type: 'money' },
  { key: 'opening', label: 'Opening stock', type: 'number' },
  { key: 'stocked_in', label: 'Stocked in', type: 'number' },
  { key: 'walkin_sold', label: 'Sold at counter', type: 'number' },
  { key: 'online_sold', label: 'Sold online', type: 'number' },
  { key: 'written_off', label: 'Expired or damaged', type: 'number' },
  { key: 'returned', label: 'Returned', type: 'number' },
  { key: 'corrections', label: 'Corrections', type: 'number' },
  { key: 'closing', label: 'Closing stock', type: 'number' },
  { key: 'sales_value', label: 'Sales value', type: 'money' },
]

/* Values worked out from a row, available to the columns above. */
export function withDerived(row) {
  const sold = Number(row.walkin_sold || 0) + Number(row.online_sold || 0)
  return { ...row, sold, sales_value: sold * Number(row.price || 0) }
}

/* The summary lines shown above the table and at the top of each download. */
export function reportSummary(rows) {
  const sum = (key) => rows.reduce((total, r) => total + Number(r[key] || 0), 0)
  return [
    { label: 'Medicines carried', value: rows.length },
    { label: 'Units stocked in', value: sum('stocked_in') },
    { label: 'Units sold', value: sum('sold') },
    { label: 'Expired or damaged', value: sum('written_off') },
    { label: 'Sales value', value: peso(sum('sales_value')) },
  ]
}

export function formatCell(value, type) {
  if (type === 'money') return peso(value)
  if (type === 'number') return Number(value || 0).toLocaleString('en-PH')
  return value ?? ''
}
