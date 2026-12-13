import { useCallback, useEffect, useState } from 'react'
import { adminApi, peso } from '../../api.js'
import { useAdmin } from './AdminRoutes.jsx'

const TABS = ['Branches', 'Services', 'Medicines', 'Accounts']

export default function Manage() {
  const [tab, setTab] = useState('Branches')
  return (
    <>
      <p className="adm-intro">Branches, services, medicines and staff accounts for the whole network.</p>
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t} type="button" className={tab === t ? 'tab active' : 'tab'} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Branches' && <BranchesTab />}
      {tab === 'Services' && <ServicesTab />}
      {tab === 'Medicines' && <MedicinesTab />}
      {tab === 'Accounts' && <AccountsTab />}
    </>
  )
}

function useCrud(path) {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const load = useCallback(() => {
    adminApi.get(path).then(setItems).catch((e) => setError(e.message))
  }, [path])
  useEffect(load, [load])
  return { items, error, setError, load }
}

/* ---------------- Branches ---------------- */

function BranchesTab() {
  const { items, error, setError, load } = useCrud('/branches')
  const empty = {
    name: '', target_client: 'Yakap only', area: '', province: '', city: '',
    address: '', phone: '', map_embed: '',
  }
  const [form, setForm] = useState(empty)
  const [editing, setEditing] = useState(null) // branch id whose map is being replaced
  const [mapDraft, setMapDraft] = useState('')

  async function add(e) {
    e.preventDefault()
    try {
      await adminApi.post('/branches', form)
      setForm(empty)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function toggle(b) {
    try {
      await adminApi.patch(`/branches/${b.id}`, { is_active: !b.is_active })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function saveMap(branchId) {
    try {
      await adminApi.patch(`/branches/${branchId}`, { map_embed: mapDraft })
      setEditing(null)
      setMapDraft('')
      setError('')
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      {error && <p className="error-box">{error}</p>}

      <form className="branch-add" onSubmit={add}>
        <h2 className="adm-section-title">Add a branch</h2>
        <div className="adm-fields">
          <label>
            Branch name
            <input required placeholder="e.g. Life Saver Medical Services - Zabarte" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>
            What the branch offers
            <select value={form.target_client} onChange={(e) => setForm({ ...form, target_client: e.target.value })}>
              <option>Yakap only</option>
              <option>Yakap and Gamot - Owned</option>
              <option>Drug Store - Stand Alone</option>
            </select>
            <span className="field-hint">Yakap is the clinic check-up programme; Gamot is the pharmacy.</span>
          </label>
          <label>
            Area
            <input required placeholder="e.g. NCR and Rizal" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
          </label>
          <label>
            Province
            <input required placeholder="e.g. Metro Manila" value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value })} />
          </label>
          <label>
            City
            <input required placeholder="e.g. Quezon City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </label>
          <label>
            <span>Street address <span className="field-optional">(optional)</span></span>
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </label>
          <label>
            <span>Phone <span className="field-optional">(optional)</span></span>
            <input placeholder="e.g. 0932 568 8028" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
        </div>

        <label className="map-field">
          <span className="map-field-label">
            Where the branch is on the map <span className="field-optional">(optional)</span>
          </span>
          <span className="field-hint">
            This puts the branch on the map and lets the website show patients their nearest branch. To get it:
            open Google Maps and find the branch, press <strong>Share</strong>, choose <strong>Embed a map</strong>,
            press <strong>Copy HTML</strong>, then paste it in the box below. It is a long piece of text starting
            with <code>&lt;iframe</code>; paste all of it. If you leave this empty, the middle of the city is used.
          </span>
          <textarea
            rows="3"
            placeholder="Paste the copied map text here"
            value={form.map_embed}
            onChange={(e) => setForm({ ...form, map_embed: e.target.value })}
          />
        </label>

        <button type="submit" className="btn btn-primary btn-sm">Add branch</button>
      </form>

      <table className="admin-table">
        <thead>
          <tr><th>Name</th><th>Type</th><th>Area</th><th>City</th><th>Map</th><th>Active</th></tr>
        </thead>
        <tbody>
          {items.map((b) => (
            <tr key={b.id} className={b.is_active ? '' : 'row-muted'}>
              <td>{b.name}</td>
              <td>{b.target_client}</td>
              <td>{b.area}</td>
              <td>{b.city}, {b.province}</td>
              <td>
                {editing === b.id ? (
                  <div className="map-edit">
                    <textarea
                      rows="2"
                      placeholder="Paste the text copied from Google Maps (Share → Embed a map → Copy HTML)"
                      aria-label="Map text from Google Maps"
                      value={mapDraft}
                      onChange={(e) => setMapDraft(e.target.value)}
                    />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => saveMap(b.id)}>Save</button>
                    <button type="button" className="link-btn" onClick={() => { setEditing(null); setMapDraft('') }}>Cancel</button>
                  </div>
                ) : (
                  <>
                    {b.latitude && b.longitude ? (
                      <span className="map-set" title={`${b.latitude}, ${b.longitude}`}>Pinned</span>
                    ) : (
                      <span className="map-unset">Not set (uses city centre)</span>
                    )}{' '}
                    <button type="button" onClick={() => { setEditing(b.id); setMapDraft('') }}>
                      {b.latitude ? 'Replace' : 'Set map'}
                    </button>
                  </>
                )}
              </td>
              <td><button type="button" onClick={() => toggle(b)}>{b.is_active ? 'Deactivate' : 'Activate'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/* ---------------- Services ---------------- */

function ServicesTab() {
  const { items, error, setError, load } = useCrud('/services')
  const empty = { name: '', description: '', duration_min: 30 }
  const [form, setForm] = useState(empty)

  async function add(e) {
    e.preventDefault()
    try {
      await adminApi.post('/services', { ...form, duration_min: Number(form.duration_min) })
      setForm(empty)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function toggle(s) {
    try {
      await adminApi.patch(`/services/${s.id}`, { is_active: !s.is_active })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      {error && <p className="error-box">{error}</p>}
      <form className="inline-form" onSubmit={add}>
        <input required placeholder="Service name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <input type="number" min="10" step="5" style={{ width: 90 }} value={form.duration_min} onChange={(e) => setForm({ ...form, duration_min: e.target.value })} />
        <button type="submit" className="btn btn-primary btn-sm">Add Service</button>
      </form>
      <table className="admin-table">
        <thead><tr><th>Service</th><th>Description</th><th>Duration</th><th>Active</th></tr></thead>
        <tbody>
          {items.map((s) => (
            <tr key={s.id} className={s.is_active ? '' : 'row-muted'}>
              <td>{s.name}</td>
              <td>{s.description}</td>
              <td>{s.duration_min} min</td>
              <td><button type="button" onClick={() => toggle(s)}>{s.is_active ? 'Deactivate' : 'Activate'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/* ---------------- Medicines ---------------- */

function MedicinesTab() {
  const { items, error, setError, load } = useCrud('/products')
  const empty = { name: '', generic_name: '', category: 'General', price: '', requires_rx: false }
  const [form, setForm] = useState(empty)

  async function add(e) {
    e.preventDefault()
    try {
      await adminApi.post('/products', { ...form, price: Number(form.price) })
      setForm(empty)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function toggle(p) {
    try {
      await adminApi.patch(`/products/${p.id}`, { is_active: !p.is_active })
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      {error && <p className="error-box">{error}</p>}
      <p className="muted">
        The master medicine list and its prices, shared by every branch. How many units a branch actually
        has is set per branch under <strong>Medicine Stock</strong>, where you can pick a branch and stock it.
      </p>
      <form className="inline-form" onSubmit={add}>
        <input required placeholder="Brand name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Generic name" value={form.generic_name} onChange={(e) => setForm({ ...form, generic_name: e.target.value })} />
        <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
        <input required type="number" step="0.01" min="0" placeholder="Price" style={{ width: 100 }} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <label className="radio">
          <input type="checkbox" checked={form.requires_rx} onChange={(e) => setForm({ ...form, requires_rx: e.target.checked })} /> ℞
        </label>
        <button type="submit" className="btn btn-primary btn-sm">Add Medicine</button>
      </form>
      <table className="admin-table">
        <thead><tr><th>Medicine</th><th>Generic</th><th>Category</th><th>Price</th><th>℞</th><th>Active</th></tr></thead>
        <tbody>
          {items.map((p) => (
            <tr key={p.id} className={p.is_active ? '' : 'row-muted'}>
              <td>{p.name}</td>
              <td>{p.generic_name}</td>
              <td>{p.category}</td>
              <td>{peso(p.price)}</td>
              <td>{p.requires_rx ? 'Yes' : ''}</td>
              <td><button type="button" onClick={() => toggle(p)}>{p.is_active ? 'Deactivate' : 'Activate'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/* ---------------- Accounts ---------------- */

/* Each branch runs on two accounts. Spelling out what each one can do here
   saves the superadmin from guessing when they create staff logins. */
const ROLE_OPTIONS = [
  {
    value: 'manager',
    label: 'Branch manager',
    blurb: 'Adds the medicines this branch carries, records deliveries, and can check stock at every other branch to refer patients.',
  },
  {
    value: 'handler',
    label: 'Branch handler',
    blurb: 'Prepares orders and bookings, and takes stock down for walk-in sales. Cannot add medicines or change branch settings.',
  },
  {
    value: 'super',
    label: 'Corporate admin',
    blurb: 'Sees every branch, creates accounts, and manages branches, services, and medicines.',
  },
]

const ROLE_LABELS = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.value, r.label]))

const EMPTY_ACCOUNT = {
  first_name: '',
  middle_initial: '',
  last_name: '',
  suffix: '',
  username: '',
  password: '',
  role: 'manager',
  branch_id: '',
}

const nameParts = (a) => ({
  first_name: a.first_name ?? '',
  middle_initial: a.middle_initial ?? '',
  last_name: a.last_name ?? '',
  suffix: a.suffix ?? '',
})

/* Staff accounts, the RMIS way: the name in parts, labelled fields, edits to
   name, role and branch, and the account actions (reset password, unlock,
   disable or re-enable), each confirmed first and recorded in the Staff log. */
function AccountsTab() {
  const { items, error, setError, load } = useCrud('/admins')
  const { admin: me } = useAdmin()
  const [branches, setBranches] = useState([])
  const [form, setForm] = useState(EMPTY_ACCOUNT)
  const [showPassword, setShowPassword] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(null) // { id, ...fields }
  const [busyId, setBusyId] = useState(null)
  const [issued, setIssued] = useState(null) // { name, password } after a reset, shown once
  const [notice, setNotice] = useState('')

  useEffect(() => {
    adminApi.get('/branches').then(setBranches).catch(() => {})
  }, [])

  /* Before migration 009 the accounts have no name parts yet. */
  const ready = items.length === 0 || items.some((a) => a.first_name !== undefined)
  const selectedRole = ROLE_OPTIONS.find((r) => r.value === form.role)
  const needsBranch = form.role !== 'super'
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value })

  /* Which branches still need one of each account, so gaps are visible at a glance. */
  const staffing = branches.map((b) => {
    const staff = items.filter((a) => a.branch_id === b.id && a.is_active)
    return {
      ...b,
      hasManager: staff.some((a) => a.role === 'manager'),
      hasHandler: staff.some((a) => a.role === 'handler'),
    }
  })
  const incomplete = staffing.filter((b) => b.is_active && (!b.hasManager || !b.hasHandler))

  async function add(e) {
    e.preventDefault()
    setSaving(true)
    try {
      const created = await adminApi.post('/admins', {
        ...form,
        branch_id: needsBranch && form.branch_id ? Number(form.branch_id) : null,
      })
      setForm(EMPTY_ACCOUNT)
      setShowPassword(false)
      setError('')
      setNotice(`Account created for ${created.display_name}. They sign in as ${created.username}.`)
      load()
    } catch (err) {
      setNotice('')
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function run(account, action) {
    setBusyId(account.id)
    setNotice('')
    try {
      await action()
      setError('')
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  const startEdit = (a) =>
    setEditing({ id: a.id, ...nameParts(a), role: a.role, branch_id: a.branch_id ? String(a.branch_id) : '' })

  const saveEdit = (a) =>
    run(a, async () => {
      await adminApi.patch(`/admins/${a.id}`, {
        first_name: editing.first_name,
        middle_initial: editing.middle_initial,
        last_name: editing.last_name,
        suffix: editing.suffix,
        role: editing.role,
        branch_id: editing.role === 'super' ? null : Number(editing.branch_id) || null,
      })
      setEditing(null)
    })

  const resetPassword = (a) => {
    const ok = window.confirm(
      `Reset the password for ${a.display_name}?\n\n` +
        'They get a temporary password, which you will see once. They must set their own password the next time they sign in.'
    )
    if (!ok) return
    run(a, async () => {
      const result = await adminApi.post(`/admins/${a.id}/reset-password`)
      setIssued({ name: a.display_name, username: a.username, password: result.temporary_password })
    })
  }

  const unlock = (a) => {
    if (!window.confirm(`Unlock ${a.display_name}'s account?\n\nThey can sign in again with their current password.`)) return
    run(a, () => adminApi.post(`/admins/${a.id}/unlock`))
  }

  const toggleActive = (a) => {
    const ok = window.confirm(
      a.is_active
        ? `Disable ${a.display_name}'s account?\n\nThey will not be able to sign in until it is re-enabled. Nothing is deleted.`
        : `Re-enable ${a.display_name}'s account?\n\nThey can sign in again.`
    )
    if (!ok) return
    run(a, () => adminApi.post(`/admins/${a.id}/status`, { is_active: !a.is_active }))
  }

  const copyIssued = () => navigator.clipboard?.writeText(issued.password).catch(() => {})
  const ed = (field) => (e) => setEditing({ ...editing, [field]: e.target.value })

  return (
    <>
      {!ready && (
        <p className="notice-box">
          The new account form needs migration 009 on the database. Until it runs, accounts can be listed but not added or
          changed.
        </p>
      )}
      {error && <p className="error-box" role="alert">{error}</p>}
      {notice && <p className="success-box" role="status">{notice}</p>}

      {issued && (
        <div className="issued-password" role="status">
          <p>
            <strong>Temporary password for {issued.name}</strong> (signs in as {issued.username}):
          </p>
          <p className="issued-value">
            <code>{issued.password}</code>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyIssued}>Copy</button>
          </p>
          <p className="field-hint">
            Give it to them in person or by phone. It is shown only this once, and they must replace it when they sign in.
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIssued(null)}>Done</button>
        </div>
      )}

      {incomplete.length > 0 && (
        <div className="staffing-note">
          <strong>Branches still missing an account:</strong>
          <ul>
            {incomplete.map((b) => (
              <li key={b.id}>
                {b.name} — needs {[!b.hasManager && 'a manager', !b.hasHandler && 'a handler'].filter(Boolean).join(' and ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      <form className="adm-card account-add" onSubmit={add} noValidate>
        <h2 className="adm-section-title">Add an account</h2>
        <div className="adm-fields account-fields">
          <label>
            <span>First name <span className="req" aria-hidden="true">*</span></span>
            <input required aria-required="true" maxLength={80} autoComplete="off" value={form.first_name} onChange={set('first_name')} />
          </label>
          <label className="field-narrow">
            <span>M.I. <span className="field-optional">(optional)</span></span>
            <input maxLength={4} autoComplete="off" value={form.middle_initial} onChange={set('middle_initial')} />
          </label>
          <label>
            <span>Last name <span className="req" aria-hidden="true">*</span></span>
            <input required aria-required="true" maxLength={80} autoComplete="off" value={form.last_name} onChange={set('last_name')} />
          </label>
          <label className="field-narrow">
            <span>Suffix <span className="field-optional">(optional)</span></span>
            <input maxLength={10} placeholder="Jr." autoComplete="off" value={form.suffix} onChange={set('suffix')} />
          </label>
          <label>
            <span>Username <span className="req" aria-hidden="true">*</span></span>
            <input required aria-required="true" maxLength={40} autoComplete="off" aria-describedby="acc-user-hint" value={form.username} onChange={set('username')} />
            <span id="acc-user-hint" className="field-hint">What they type to sign in. Letters, numbers, dots or dashes.</span>
          </label>
          <label>
            <span>Password <span className="req" aria-hidden="true">*</span></span>
            <span className="password-input">
              <input
                required
                aria-required="true"
                type={showPassword ? 'text' : 'password'}
                minLength={8}
                autoComplete="new-password"
                aria-describedby="acc-pw-hint"
                value={form.password}
                onChange={set('password')}
              />
              <button type="button" className="password-toggle" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </span>
            <span id="acc-pw-hint" className="field-hint">At least 8 characters.</span>
          </label>
          <label>
            <span>Role <span className="req" aria-hidden="true">*</span></span>
            <select value={form.role} onChange={set('role')}>
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </label>
          {needsBranch && (
            <label>
              <span>Branch <span className="req" aria-hidden="true">*</span></span>
              <select required aria-required="true" value={form.branch_id} onChange={set('branch_id')}>
                <option value="">Choose a branch…</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        {selectedRole && <p className="field-hint role-blurb">{selectedRole.blurb}</p>}
        <div>
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !ready}>
            {saving ? 'Adding…' : 'Add account'}
          </button>
        </div>
      </form>

      <p className="adm-count">{items.length} {items.length === 1 ? 'account' : 'accounts'}</p>
      <div className="report-table-wrap">
        <table className="admin-table accounts-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Branch</th>
              <th>Status</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((a) => {
              const isEditing = editing?.id === a.id
              const busy = busyId === a.id
              return (
                <tr key={a.id} className={a.is_active ? '' : 'row-muted'}>
                  {isEditing ? (
                    <>
                      <td>
                        <div className="edit-name">
                          <input aria-label="First name" placeholder="First name" maxLength={80} value={editing.first_name} onChange={ed('first_name')} />
                          <input aria-label="Middle initial" placeholder="M.I." maxLength={4} value={editing.middle_initial} onChange={ed('middle_initial')} />
                          <input aria-label="Last name" placeholder="Last name" maxLength={80} value={editing.last_name} onChange={ed('last_name')} />
                          <input aria-label="Suffix" placeholder="Suffix" maxLength={10} value={editing.suffix} onChange={ed('suffix')} />
                        </div>
                        <span className="muted small">@{a.username}</span>
                      </td>
                      <td>
                        <select aria-label="Role" value={editing.role} onChange={ed('role')}>
                          {ROLE_OPTIONS.map((r) => (
                            <option key={r.value} value={r.value}>{r.label}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        {editing.role === 'super' ? (
                          <span className="muted">All branches</span>
                        ) : (
                          <select aria-label="Branch" value={editing.branch_id} onChange={ed('branch_id')}>
                            <option value="">Choose a branch…</option>
                            {branches.map((b) => (
                              <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                          </select>
                        )}
                      </td>
                      <td>
                        <AccountStatus a={a} />
                      </td>
                      <td className="row-actions-cell">
                        <div className="row-actions">
                          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => saveEdit(a)}>
                            {busy ? 'Saving…' : 'Save'}
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setEditing(null)}>
                            Cancel
                          </button>
                        </div>
                      </td>
                    </>
                  ) : (
                    <>
                      <td>
                        <strong>{a.display_name}</strong>
                        <br />
                        <span className="muted small">@{a.username}</span>
                      </td>
                      <td>{ROLE_LABELS[a.role] || a.role}</td>
                      <td>{a.role === 'super' ? 'All branches' : a.branches?.name || '—'}</td>
                      <td>
                        <AccountStatus a={a} />
                      </td>
                      <td className="row-actions-cell">
                        <div className="row-actions">
                          <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !ready} onClick={() => startEdit(a)}>
                            Edit
                          </button>
                          {a.locked_at && (
                            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => unlock(a)}>
                              Unlock
                            </button>
                          )}
                          {/* Your own password is changed from My password; you cannot disable yourself. */}
                          {a.id !== me.id && (
                            <>
                              <button type="button" className="btn btn-secondary btn-sm" disabled={busy || !ready} onClick={() => resetPassword(a)}>
                                Reset password
                              </button>
                              <button type="button" className={a.is_active ? 'btn btn-danger btn-sm' : 'btn btn-secondary btn-sm'} disabled={busy} onClick={() => toggleActive(a)}>
                                {busy ? 'Working…' : a.is_active ? 'Disable' : 'Enable'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

function AccountStatus({ a }) {
  return (
    <span className="account-status">
      <span className={`activity-badge ${a.is_active ? 'is-good' : 'is-bad'}`}>{a.is_active ? 'Active' : 'Disabled'}</span>
      {a.locked_at && <span className="activity-badge is-bad">Locked</span>}
      {a.must_change_password && <span className="activity-badge is-warn">Temporary password</span>}
    </span>
  )
}
