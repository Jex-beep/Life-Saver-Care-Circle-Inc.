import { useId, useState } from 'react'
import { cleanMobileInput, emailError, mobileError } from '../contact.js'

/* "How should we contact you?" — the patient picks mobile or email as the
   main contact (required); the other field is optional but still checked.
   Errors show under each field while typing, or after leaving an empty
   required field. */
export default function ContactFields({ method, onMethod, phone, onPhone, email, onEmail }) {
  const id = useId()
  const [left, setLeft] = useState({ phone: false, email: false })

  const phoneErr = mobileError(phone, method === 'mobile')
  const emailErr = emailError(email, method === 'email')
  const showPhoneErr = phoneErr && (phone || left.phone)
  const showEmailErr = emailErr && (email || left.email)

  const field = (key, { label, required, input, error }) => (
    <label className={`contact-field ${error ? 'has-error' : ''}`}>
      <span>
        {label} {required ? <span aria-hidden="true">*</span> : <span className="muted">(optional)</span>}
      </span>
      {input({
        required,
        'aria-required': required,
        'aria-invalid': !!error,
        'aria-describedby': error ? `${id}-${key}-error` : undefined,
        onBlur: () => setLeft((l) => ({ ...l, [key]: true })),
      })}
      {error && (
        <span id={`${id}-${key}-error`} className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  )

  const mobileField = field('phone', {
    label: 'Mobile number',
    required: method === 'mobile',
    error: showPhoneErr ? phoneErr : null,
    input: (a11y) => (
      <input
        {...a11y}
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="09XXXXXXXXX"
        value={phone}
        onChange={(e) => onPhone(cleanMobileInput(e.target.value))}
      />
    ),
  })

  const emailField = field('email', {
    label: 'Email',
    required: method === 'email',
    error: showEmailErr ? emailErr : null,
    input: (a11y) => (
      <input
        {...a11y}
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="name@example.com"
        value={email}
        onChange={(e) => onEmail(e.target.value.replace(/\s/g, ''))}
      />
    ),
  })

  return (
    <>
      <fieldset className="contact-choice">
        <legend>How should we contact you?</legend>
        <div className="contact-options">
          {[
            ['mobile', 'Mobile number'],
            ['email', 'Email'],
          ].map(([value, label]) => (
            <label key={value} className={`contact-option ${method === value ? 'is-active' : ''}`}>
              <input
                type="radio"
                name={`${id}-contact`}
                value={value}
                checked={method === value}
                onChange={() => onMethod(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      {/* the main contact comes first */}
      {method === 'mobile' ? (
        <>
          {mobileField}
          {emailField}
        </>
      ) : (
        <>
          {emailField}
          {mobileField}
        </>
      )}
    </>
  )
}
