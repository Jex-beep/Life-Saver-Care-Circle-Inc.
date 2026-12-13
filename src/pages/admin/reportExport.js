/**
 * Report periods and downloads, built in the browser with no extra packages.
 *
 *   CSV   — plain text that Excel, Google Sheets and Numbers all open
 *   Excel — a real .xlsx workbook (a zip of a few XML files, written here)
 *   PDF   — the browser's own print window, where staff pick "Save as PDF"
 */

import { REPORT_TITLE, REPORT_BRAND, REPORT_COLUMNS, cellValue, formatCell } from './reportTemplate.js'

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
const preparedAt = () => new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'long', timeStyle: 'short' })

function headerLines({ branchName, periodText, summary }) {
  return [
    [REPORT_BRAND.company],
    [REPORT_TITLE],
    ['Branch', branchName],
    ['Period', periodText],
    ['Generated', preparedAt()],
    [],
    ...summary.map((s) => [s.label, s.value]),
    [],
  ]
}

/* What a data cell holds in a download: dates stay YYYY-MM-DD, numbers stay numbers. */
const rawCell = (row, c) => {
  const v = cellValue(row, c)
  return c.type === 'text' || c.type === 'date' ? v ?? '' : Number(v || 0)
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
    ...report.rows.map((r) => REPORT_COLUMNS.map((c) => rawCell(r, c))),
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

/* Excel colours are ARGB hex without the #. */
const argb = (hex) => `FF${hex.replace('#', '').toUpperCase()}`

/* Cell styles, in the Lifesaver colours:
     0 plain · 1 bold label · 2 report title · 3 company name · 4 column heading (white on orange)
     5+ data cells: one per kind (below), each plain or on the pale tint that shades every other medicine. */
const DATA_KINDS = ['date', 'text', 'name', 'number', 'balance', 'money']
const STYLE = { plain: 0, label: 1, title: 2, company: 3, heading: 4 }
const dataStyle = (kind, tinted) => 5 + DATA_KINDS.indexOf(kind) * 2 + (tinted ? 1 : 0)

function stylesXml() {
  const { primary, tint, ink } = REPORT_BRAND
  /* numFmt, font for each data kind. Fonts: 0 normal, 1 bold, 2 title, 3 company, 4 heading. */
  const kinds = { date: [165, 0], text: [0, 0], name: [0, 1], number: [3, 0], balance: [3, 1], money: [164, 0] }
  const dataXfs = DATA_KINDS.flatMap((k) => {
    const [fmt, font] = kinds[k]
    return [0, 3].map(
      (fill) =>
        `<xf numFmtId="${fmt}" fontId="${font}" fillId="${fill}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>`
    )
  })
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="0" fontId="4" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>',
    ...dataXfs,
  ]
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;₱&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="dd\\-mmm\\-yyyy"/></numFmts>
<fonts count="5">
<font><sz val="11"/><color rgb="${argb(ink)}"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="${argb(ink)}"/><name val="Calibri"/></font>
<font><b/><sz val="18"/><color rgb="${argb(ink)}"/><name val="Calibri"/></font>
<font><b/><sz val="12"/><color rgb="${argb(primary)}"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
</fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="${argb(primary)}"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="${argb(tint)}"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
<border><left/><right/><top/><bottom style="thin"><color rgb="FFE4E6EE"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`
}

/* Excel stores a date as the number of days since 30 Dec 1899. */
const excelDay = (day) => (Date.parse(`${day}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000

const dataKind = (c) => {
  if (c.type === 'date') return 'date'
  if (c.type === 'money') return 'money'
  if (c.key === 'name') return 'name'
  if (c.key === 'balance') return 'balance'
  return c.type === 'number' ? 'number' : 'text'
}

function sheetXml(report) {
  const out = []
  const cell = (ref, value, style) => {
    if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}" s="${style}"><v>${value}</v></c>`
    if (value === '' || value == null) return ''
    return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`
  }
  let r = 0
  const row = (cells, attrs = '') => {
    r += 1
    out.push(`<row r="${r}"${attrs}>${cells.map(([v, s], i) => cell(`${colName(i)}${r}`, v, s)).join('')}</row>`)
  }

  headerLines(report).forEach((line, i) =>
    row(line.map((v, j) => [v, i === 0 ? STYLE.company : i === 1 ? STYLE.title : j === 0 ? STYLE.label : STYLE.plain]))
  )
  row(REPORT_COLUMNS.map((c) => [c.label, STYLE.heading]), ' ht="30" customHeight="1"')
  const headerRow = r
  /* Every other medicine's block is shaded, so each block reads as one unit. */
  let tinted = true
  for (const item of report.rows) {
    if (item.blockStart) tinted = !tinted
    row(
      REPORT_COLUMNS.map((c) => {
        const v = rawCell(item, c)
        return [c.type === 'date' && v ? excelDay(v) : v, dataStyle(dataKind(c), tinted)]
      })
    )
  }

  const cols = REPORT_COLUMNS.map((c, i) => {
    const width = c.key === 'name' ? 34 : c.type === 'date' ? 14 : c.type === 'text' ? 24 : 16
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
    'xl/styles.xml': stylesXml(),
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

/* The report as a printable page in the Lifesaver look: logo, brand orange, header and shaded medicine blocks. */
export function buildPdfHtml(report) {
  const { primary, tint, ink, font, fontHref, logo, company } = REPORT_BRAND
  const head = REPORT_COLUMNS.map((c) => `<th class="${c.type} k-${c.key}">${xmlEscape(c.label)}</th>`).join('')
  let shaded = true
  const body = report.rows
    .map((r) => {
      if (r.blockStart) shaded = !shaded
      const cls = [r.blockStart ? 'start' : '', shaded ? 'shade' : ''].filter(Boolean).join(' ')
      return `<tr class="${cls}">${REPORT_COLUMNS.map(
        (c) => `<td class="${c.type} k-${c.key}">${xmlEscape(formatCell(cellValue(r, c), c.type))}</td>`
      ).join('')}</tr>`
    })
    .join('')
  const summary = report.summary
    .map((s) => `<div><span>${xmlEscape(s.label)}</span><strong>${xmlEscape(s.value)}</strong></div>`)
    .join('')
  const logoUrl = typeof location === 'undefined' ? logo : new URL(logo, location.origin).href
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${xmlEscape(report.fileName('pdf').replace(/\.pdf$/, ''))}</title>
<link rel="stylesheet" href="${xmlEscape(fontHref)}">
<style>
@page { size: A4 landscape; margin: 11mm 12mm; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font: 10.5px/1.4 ${font}; color: ${ink}; margin: 0; }
.brand { display: flex; align-items: center; justify-content: space-between; gap: 16px;
         padding-bottom: 10px; border-bottom: 3px solid ${primary}; margin-bottom: 12px; }
.brand img { height: 64px; margin: -8px -4px; }
.brand .co { font-weight: 700; color: ${primary}; font-size: 11px; letter-spacing: .3px; }
h1 { font: 800 20px/1.15 ${font}; margin: 0; }
.meta { text-align: right; color: #555b6e; font-size: 10.5px; line-height: 1.55; }
.meta b { color: ${ink}; }
.summary { display: flex; gap: 8px; margin-bottom: 12px; }
.summary div { flex: 1; background: ${tint}; border-radius: 8px; padding: 7px 10px; display: flex; flex-direction: column; }
.summary span { color: #555b6e; font-size: 9.5px; }
.summary strong { font-size: 14px; font-weight: 800; }
table { width: 100%; border-collapse: collapse; }
th { background: ${primary}; color: #fff; font-weight: 700; font-size: 9.5px; padding: 6px; text-align: left; }
td { padding: 4px 6px; border-bottom: 1px solid #eceef3; }
tr.shade td { background: ${tint}; }
tr.start td { border-top: 1.5px solid #d4d7e2; }
td.k-name { font-weight: 700; }
td.k-balance { font-weight: 700; }
td.number, td.money, th.number, th.money { text-align: right; white-space: nowrap; }
td.date { white-space: nowrap; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
.foot { margin-top: 10px; color: #8a8fa3; font-size: 9px; }
</style></head><body>
<header class="brand">
  <div style="display:flex;align-items:center;gap:14px">
    <img src="${xmlEscape(logoUrl)}" alt="">
    <div><div class="co">${xmlEscape(company)}</div><h1>${xmlEscape(REPORT_TITLE)}</h1></div>
  </div>
  <div class="meta"><b>${xmlEscape(report.branchName)}</b><br>${xmlEscape(report.periodText)}<br>Generated ${xmlEscape(preparedAt())}</div>
</header>
<div class="summary">${summary}</div>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
<p class="foot">Beginning Balance + Additional − Sold − Expired / Damaged ± Adjustments = Balance. Each day's Balance is the next day's Beginning Balance.</p>
</body></html>`
}

/* Opens the print window on a branded copy of the report; "Save as PDF" makes the file. */
export function printPdf(report) {
  const html = buildPdfHtml(report)

  /* A hidden frame keeps the staff page as it is while the print window is open. */
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'
  frame.onload = async () => {
    /* Wait for the brand font so the PDF is not printed in a fallback font. */
    await frame.contentDocument.fonts?.ready
    frame.contentWindow.focus()
    frame.contentWindow.print()
    setTimeout(() => frame.remove(), 60_000)
  }
  frame.srcdoc = html
  document.body.appendChild(frame)
}
