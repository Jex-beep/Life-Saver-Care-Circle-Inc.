/* Contact checks for patient forms. Same rules as src/contact.js on the site. */

/* Strip spaces, dashes, dots and brackets; "+639XXXXXXXXX" -> "09XXXXXXXXX". */
export function normalizeMobile(raw) {
  const s = String(raw ?? '').trim().replace(/[\s\-().]/g, '')
  return /^\+639\d{9}$/.test(s) ? `0${s.slice(3)}` : s
}

export const isValidMobile = (v) => /^09\d{9}$/.test(v)

export const isValidEmail = (v) => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)

/* Returns { phone, email } cleaned, or { error } with a message for the patient.
   At least one contact is required; whatever is filled in must be valid. */
export function checkContact({ phone, email }) {
  const p = normalizeMobile(phone)
  const e = String(email ?? '').trim()
  if (!p && !e) return { error: 'Please give a mobile number or an email address so we can reach you' }
  if (p && !isValidMobile(p)) return { error: 'Mobile number must be 11 digits starting with 09' }
  if (e && !isValidEmail(e)) return { error: 'Please enter a valid email address, like name@example.com' }
  return { phone: p, email: e }
}
