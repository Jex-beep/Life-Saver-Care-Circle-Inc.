/**
 * Report periods and downloads, built in the browser with no extra packages.
 *
 *   CSV   — plain text that Excel, Google Sheets and Numbers all open
 *   Excel — a real .xlsx workbook (a zip of a few XML files, written here)
 *   PDF   — the browser's own print window, where staff pick "Save as PDF"
 */

import { REPORT_TITLE, REPORT_COLUMNS, formatCell } from './reportTemplate.js'

/* ---------------- Periods, in Philippine calendar days ---------------- */

export const PERIODS = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
]

/* Today's date in the Philippines, as YYYY-MM-DD. */
export const phToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })

/* Dates are handled as plain calendar days (UTC midnight) so no clock shifts them. */
const toDate = (day) => new Date(`${day}T00:00:00Z`)
const toDay = (date) => date.toISOString().slice(0, 10)
const addDays = (day, n) => {
  const d = toDate(day)
  d.setUTCDate(d.getUTCDate() + n)
  return toDay(d)
}

/* The period containing `day`. Weeks run Monday to Sunday. */
export function periodRange(period, day) {
  const d = toDate(day)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth()
  if (period === 'weekly') {
    const sinceMonday = (d.getUTCDay() + 6) % 7
    const from = addDays(day, -sinceMonday)
    return { from, to: addDays(from, 6) }
  }
  if (period === 'monthly') {
    return { from: toDay(new Date(Date.UTC(y, m, 1))), to: toDay(new Date(Date.UTC(y, m + 1, 0))) }
  }
  if (period === 'quarterly') {
    const first = Math.floor(m / 3) * 3
    return { from: toDay(new Date(Date.UTC(y, first, 1))), to: toDay(new Date(Date.UTC(y, first + 3, 0))) }
  }
  return { from: day, to: day }
}

export function rangeLabel(period, { from, to }) {
  const fmt = (day, opts) => toDate(day).toLocaleDateString('en-PH', { timeZone: 'UTC', ...opts })
  if (period === 'daily') return fmt(from, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  if (period === 'monthly') return fmt(from, { month: 'long', year: 'numeric' })
  if (period === 'quarterly') {
    return `Q${Math.floor(toDate(from).getUTCMonth() / 3) + 1} ${toDate(from).getUTCFullYear()} (${fmt(from, { month: 'short', day: 'numeric' })} – ${fmt(to, { month: 'short', day: 'numeric', year: 'numeric' })})`
  }
  return `${fmt(from, { month: 'short', day: 'numeric' })} – ${fmt(to, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

/* ---------------- Shared ---------------- */

export function reportFileName(branchName, { from, to }, ext) {
  const branch = (branchName || 'branch').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()
  const span = from === to ? from : `${from}_to_${to}`
  return `inventory-report_${branch}_${span}.${ext}`
}

function download(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/* The lines that open every download, above the table. */
function headerLines({ branchName, periodText, summary }) {
  return [
    [REPORT_TITLE],
    ['Branch', branchName],
    ['Period', periodText],
    ['Prepared', new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })],
    [],
    ...summary.map((s) => [s.label, s.value]),
    [],
  ]
}

/* ---------------- CSV ---------------- */

const csvCell = (v) => {
  const s = String(v ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function buildCsv(report) {
  const lines = [
    ...headerLines(report),
    REPORT_COLUMNS.map((c) => c.label),
    /* Raw numbers, so a spreadsheet can add them up. */
    ...report.rows.map((r) => REPORT_COLUMNS.map((c) => (c.type === 'text' ? r[c.key] ?? '' : Number(r[c.key] || 0)))),
  ]
  /* The BOM makes Excel read the file as UTF-8, so ₱ and ñ come out right. */
  return '﻿' + lines.map((line) => line.map(csvCell).join(',')).join('\r\n')
}

export function downloadCsv(report) {
  download(new Blob([buildCsv(report)], { type: 'text/csv;charset=utf-8' }), report.fileName('csv'))
}

/* ---------------- Excel (.xlsx) ---------------- */

/* Characters below space (other than tab and line breaks) are not allowed in XML. */
const isAllowedChar = (ch) => ch >= ' ' || ch === '\t' || ch === '\n' || ch === '\r'

const xmlEscape = (s) =>
  Array.from(String(s ?? ''))
    .filter(isAllowedChar)
    .join('')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const colName = (i) => {
  let n = i + 1
  let s = ''
  while (n > 0) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

/* Styles: 0 plain, 1 bold, 2 bold title, 3 whole number, 4 peso. */
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;₱&quot;#,##0.00"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

function sheetXml(report) {
  const out = []
  const cell = (ref, value, style) => {
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}" s="${style}"><v>${value}</v></c>`
    if (value === '' || value == null) return ''
    return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`
  }
  let r = 0
  const row = (cells) => {
    r += 1
    out.push(`<row r="${r}">${cells.map(([v, s], i) => cell(`${colName(i)}${r}`, v, s)).join('')}</row>`)
  }

  headerLines(report).forEach((line, i) => row(line.map((v, j) => [v, i === 0 ? 2 : j === 0 ? 1 : 0])))
  row(REPORT_COLUMNS.map((c) => [c.label, 1]))
  const headerRow = r
  for (const item of report.rows) {
    row(
      REPORT_COLUMNS.map((c) =>
        c.type === 'text' ? [item[c.key] ?? '', 0] : [Number(item[c.key] || 0), c.type === 'money' ? 4 : 3]
      )
    )
  }

  const cols = REPORT_COLUMNS.map((c, i) => {
    const width = i === 0 ? 34 : c.type === 'text' ? 24 : 15
    return `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`
  }).join('')
  /* Keeps the column headings in view and gives each one a filter arrow. */
  const lastCol = colName(REPORT_COLUMNS.length - 1)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols>
<sheetData>${out.join('')}</sheetData>
<autoFilter ref="A${headerRow}:${lastCol}${r}"/>
</worksheet>`
}

function workbookFiles(report) {
  return {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Inventory" sheetId="1" r:id="rId1"/></sheets>
</workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    'xl/styles.xml': STYLES_XML,
    'xl/worksheets/sheet1.xml': sheetXml(report),
  }
}

/* A zip with no compression ("stored"), which is all an .xlsx needs. */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/* Returns the zip's bytes. */
export function zipStored(files) {
  const enc = new TextEncoder()
  const parts = []
  const central = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = enc.encode(name)
    const data = typeof content === 'string' ? enc.encode(content) : content
    const crc = crc32(data)

    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // names are UTF-8
    local.setUint16(8, 0, true) // stored, not compressed
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, nameBytes.length, true)
    parts.push(new Uint8Array(local.buffer), nameBytes, data)

    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    entry.setUint16(6, 20, true)
    entry.setUint16(8, 0x0800, true)
    entry.setUint32(16, crc, true)
    entry.setUint32(20, data.length, true)
    entry.setUint32(24, data.length, true)
    entry.setUint16(28, nameBytes.length, true)
    entry.setUint32(42, offset, true)
    central.push(new Uint8Array(entry.buffer), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0)
  const count = Object.keys(files).length
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, count, true)
  end.setUint16(10, count, true)
  end.setUint32(12, centralSize, true)
  end.setUint32(16, offset, true)

  const all = [...parts, ...central, new Uint8Array(end.buffer)]
  const bytes = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of all) {
    bytes.set(p, at)
    at += p.length
  }
  return bytes
}

export function buildXlsx(report) {
  return zipStored(workbookFiles(report))
}

export function downloadXlsx(report) {
  const blob = new Blob([buildXlsx(report)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  download(blob, report.fileName('xlsx'))
}

/* ---------------- PDF ---------------- */

/* Opens the print window on a clean copy of the report; "Save as PDF" makes the file. */
export function printPdf(report) {
  const head = REPORT_COLUMNS.map((c) => `<th class="${c.type}">${xmlEscape(c.label)}</th>`).join('')
  const body = report.rows
    .map(
      (r) =>
        `<tr>${REPORT_COLUMNS.map((c) => `<td class="${c.type}">${xmlEscape(formatCell(r[c.key], c.type))}</td>`).join('')}</tr>`
    )
    .join('')
  const summary = report.summary
    .map((s) => `<div><span>${xmlEscape(s.label)}</span><strong>${xmlEscape(s.value)}</strong></div>`)
    .join('')
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${xmlEscape(report.fileName('pdf').replace(/\.pdf$/, ''))}</title>
<style>
@page { size: A4 landscape; margin: 12mm; }
body { font: 11px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f2333; margin: 0; }
h1 { font-size: 18px; margin: 0 0 4px; }
.meta { color: #555b6e; margin-bottom: 12px; }
.summary { display: flex; flex-wrap: wrap; gap: 8px 24px; margin-bottom: 14px; }
.summary div { display: flex; flex-direction: column; }
.summary span { color: #555b6e; font-size: 10px; }
.summary strong { font-size: 14px; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 5px 6px; border-bottom: 1px solid #d9dbe4; text-align: left; vertical-align: top; }
th { font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.4px; color: #555b6e; border-bottom: 1.5px solid #1f2333; }
td.number, td.money, th.number, th.money { text-align: right; white-space: nowrap; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
</style></head><body>
<h1>${xmlEscape(REPORT_TITLE)}</h1>
<div class="meta">${xmlEscape(report.branchName)} · ${xmlEscape(report.periodText)} · Prepared ${xmlEscape(
    new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
  )}</div>
<div class="summary">${summary}</div>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
</body></html>`

  /* A hidden frame keeps the staff page as it is while the print window is open. */
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'
  frame.onload = () => {
    frame.contentWindow.focus()
    frame.contentWindow.print()
    setTimeout(() => frame.remove(), 60_000)
  }
  frame.srcdoc = html
  document.body.appendChild(frame)
}
