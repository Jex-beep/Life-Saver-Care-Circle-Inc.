/* Contact details on patient forms (booking, pharmacy checkout, Ask us).
   The API runs the same checks in server/src/contact.js. */

/* While typing: keep digits and a leading "+", drop letters, spaces, dashes. */
export function cleanMobileInput(raw) {
  const s = String(raw ?? '')
  const plus = s.trimStart().startsWith('+')
  return (plus ? '+' : '') + s.replace(/\D/g, '').slice(0, plus ? 12 : 11)
}

/* "+639171234567" -> "09171234567"; anything else is returned as typed. */
export function normalizeMobile(v) {
  const s = cleanMobileInput(v)
  return /^\+639\d{9}$/.test(s) ? `0${s.slice(3)}` : s
}

export function mobileError(value, required) {
  const v = cleanMobileInput(value)
  if (!v) return required ? 'Enter your mobile number.' : null
  if (v.startsWith('+')) {
    return /^\+639\d{9}$/.test(v) ? null : 'Mobile number must be +63 followed by 10 digits starting with 9.'
  }
  return /^09\d{9}$/.test(v) ? null : 'Mobile number must be 11 digits starting with 09.'
}

export function emailError(value, required) {
  const v = String(value ?? '').trim()
  if (!v) return required ? 'Enter your email address.' : null
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : 'Enter an email address like name@example.com.'
}

/* First problem with the contact fields, or null when they are fine.
   method = 'mobile' | 'email': the patient's main contact (required);
   the other one is optional but still checked if filled in. */
export function contactProblem({ method, phone, email }) {
  return mobileError(phone, method === 'mobile') || emailError(email, method === 'email')
}
