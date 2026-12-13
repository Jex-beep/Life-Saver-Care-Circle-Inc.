import { useState } from 'react'
import { adminApi, setAdminSession } from '../../api.js'
import { useAdmin } from './AdminRoutes.jsx'
import { EyeIcon } from '../../components/Icons.jsx'

const MIN = 8

/**
 * Change your own password. `forced` is the full-screen version shown after
 * the corporate admin resets a password: the temporary password works for
 * nothing else until a new one is set.
 */
export default function ChangePassword({ forced = false }) {
  const { admin, logout, replaceSession } = useAdmin()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [saving, setSaving] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setDone(false)
    if (next.length < MIN) return setError(`The new password must be at least ${MIN} characters.`)
    if (next !== again) return setError('The two new passwords do not match.')
    setSaving(true)
    try {
      const session = await adminApi.post('/me/password', { current_password: current, new_password: next })
      setAdminSession(session)
      replaceSession(session)
      setCurrent('')
      setNext('')
      setAgain('')
      setError('')
      setDone(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const type = show ? 'text' : 'password'
  const form = (
    <form className={forced ? 'admin-login' : 'adm-card password-form'} onSubmit={submit} noValidate>
      {forced && <img src="/rectangle-type-logo.png" alt="Life Saver" className="admin-logo center-logo" />}
      {forced ? (
        <p className="adm-intro">
          Hi {admin.display_name || admin.username}. You signed in with a temporary password. Set your own password to
          continue.
        </p>
      ) : (
        <p className="adm-intro">Change the password you sign in with. Use at least {MIN} characters.</p>
      )}

      {error && <p className="error-box" role="alert">{error}</p>}
      {done && <p className="success-box" role="status">Your password is changed.</p>}

      <div className="adm-fields password-fields">
        <label>
          {forced ? 'Temporary password' : 'Current password'}
          <input type={type} autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label>
          New password
          <input type={type} autoComplete="new-password" required minLength={MIN} aria-describedby="pw-hint" value={next} onChange={(e) => setNext(e.target.value)} />
          <span id="pw-hint" className="field-hint">At least {MIN} characters.</span>
        </label>
        <label>
          New password again
          <input type={type} autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
      </div>

      <button type="button" className="btn btn-secondary btn-sm show-pw" onClick={() => setShow((s) => !s)} aria-pressed={show}>
        <EyeIcon size={15} /> {show ? 'Hide passwords' : 'Show passwords'}
      </button>

      <div className="password-actions">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save new password'}
        </button>
        {forced && (
          <button type="button" className="btn btn-secondary" onClick={logout}>
            Sign out
          </button>
        )}
      </div>
    </form>
  )

  return forced ? <div className="admin-login-wrap">{form}</div> : form
}
