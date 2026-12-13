import { useEffect, useMemo, useState } from 'react'
import { adminApi, getAdminBranches } from '../../api.js'
import { useAdmin } from './AdminRoutes.jsx'
import { REPORT_TITLE, REPORT_BRAND, REPORT_COLUMNS, withDerived, cellValue, reportSummary, formatCell } from './reportTemplate.js'
import {
  PERIODS,
  phToday,
  periodRange,
  rangeLabel,
  reportFileName,
  downloadCsv,
  downloadXlsx,
  printPdf,
} from './reportExport.js'

/* Every other medicine's block is shaded, and each block starts with a rule. */
const rowClass = (r) => [r.blockStart ? 'block-start' : '', r.blockNo % 2 === 0 ? 'block-shade' : ''].filter(Boolean).join(' ')

const cellClass = (c) =>
  [c.type === 'number' || c.type === 'money' ? 'num' : '', c.type === 'date' ? 'nowrap' : '', `col-${c.key}`]
    .filter(Boolean)
    .join(' ')

/**
 * Inventory reports for one branch over a day, week, month or quarter
 * (Philippine calendar days), downloadable as Excel, PDF or CSV.
 * Branch managers only ever get their own branch; the server enforces it.
 */
export default function Reports() {
  const { admin, isSuper } = useAdmin()
  const [period, setPeriod] = useState('monthly')
  const [day, setDay] = useState(phToday)
  const [branches, setBranches] = useState([])
  const [branchId, setBranchId] = useState(null)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const range = useMemo(() => periodRange(period, day || phToday()), [period, day])
  const periodText = rangeLabel(period, range)

  useEffect(() => {
    if (!isSuper) return
    getAdminBranches()
      .then((list) => {
        setBranches(list)
        setBranchId((current) => current ?? list[0]?.id ?? null)
      })
      .catch((e) => setError(e.message))
  }, [isSuper])

  useEffect(() => {
    if (isSuper && !branchId) return
    const q = new URLSearchParams({ from: range.from, to: range.to })
    if (isSuper) q.set('branch_id', branchId)
    setLoading(true)
    adminApi
      .get(`/reports/inventory?${q}`)
      .then((result) => {
        setData(result)
        setError('')
      })
      .catch((e) => {
        setData(null)
        setError(e.message)
      })
      .finally(() => setLoading(false))
  }, [isSuper, branchId, range.from, range.to])

  const rows = useMemo(() => withDerived(data?.rows || []), [data])
  const summary = useMemo(() => reportSummary(rows), [rows])
  const branchName = data?.branch?.name || admin.branch_name || ''

  const report = {
    branchName,
    periodText,
    summary,
    rows,
    fileName: (ext) => reportFileName(branchName, range, ext),
  }
  const canDownload = !loading && rows.length > 0

  return (
    <>
      <p className="adm-intro">
        Each medicine's stock day by day over a day, week, month or quarter: what it began with, what came in, what
        went out and what was left. Download it for your records as Excel, PDF or CSV.
      </p>

      <div className="filter-bar">
        {isSuper && (
          <select value={branchId || ''} onChange={(e) => setBranchId(Number(e.target.value))} aria-label="Branch">
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}
        <select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Report period">
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
        <label className="filter-field">
          Any day in the period
          <input type="date" value={day} max={phToday()} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>

      <div className="report-head">
        <div className="report-brand">
          <img src={REPORT_BRAND.logo} alt="" />
          <div>
            <p className="report-company">{REPORT_BRAND.company}</p>
            <h2 className="adm-section-title">
              {REPORT_TITLE} · {periodText}
            </h2>
            <p className="adm-count">{branchName}</p>
          </div>
        </div>
        <div className="report-downloads" role="group" aria-label="Download this report">
          <button type="button" className="btn btn-primary btn-sm" disabled={!canDownload} onClick={() => downloadXlsx(report)}>
            Download Excel
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!canDownload} onClick={() => printPdf(report)}>
            Save as PDF
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!canDownload} onClick={() => downloadCsv(report)}>
            Download CSV
          </button>
        </div>
      </div>

      {error && <p className="error-box">{error}</p>}

      {rows.length > 0 && (
        <div className="report-summary">
          {summary.map((s) => (
            <div key={s.label} className="report-stat">
              <span>{s.label}</span>
              <strong>{s.value}</strong>
            </div>
          ))}
        </div>
      )}

      {loading && <p className="adm-empty">Building the report…</p>}
      {!loading && !error && data && rows.length === 0 && (
        <p className="adm-empty">No medicine at this branch had stock or any movement in this period, so there is nothing to report.</p>
      )}

      {!loading && rows.length > 0 && (
        <div className="report-table-wrap">
          <table className="admin-table report-table">
            <thead>
              <tr>
                {REPORT_COLUMNS.map((c) => (
                  <th key={c.key} className={c.type === 'number' || c.type === 'money' ? 'num' : ''}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.product_id}-${r.day}`} className={rowClass(r)}>
                  {REPORT_COLUMNS.map((c) => (
                    <td key={c.key} className={cellClass(c)}>
                      {formatCell(cellValue(r, c), c.type)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="adm-count">
        "Save as PDF" opens your browser's print window: choose <strong>Save as PDF</strong> as the printer.
      </p>
    </>
  )
}
