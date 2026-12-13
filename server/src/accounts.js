/* Rules for staff accounts, following the RMIS way of doing them: the
   name in parts, checked on the server (the browser can be bypassed),
   random temporary passwords on reset, and a lock after too many wrong
   passwords in a row. Pure (no database), so each rule can be checked
   on its own. */

import { randomInt } from 'node:crypto'

export const ROLES = ['manager', 'handler', 'super']
export const PASSWORD_MIN_LENGTH = 8
export const MAX_FAILED_LOGINS = 5

const NAME_PART_MAX = 80
const tidy = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

export function passwordProblem(password) {
  const pwd = String(password ?? '')
  if (pwd.length < PASSWORD_MIN_LENGTH) return `The password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  if (pwd.length > 200) return 'The password must be 200 characters or fewer.'
  return null
}

/* "Juan", "D", "Dela Cruz", "Jr." -> "Juan D. Dela Cruz Jr." */
export function fullName({ first_name, middle_initial, last_name, suffix }) {
  return [first_name, middle_initial && `${middle_initial}.`, last_name, suffix].filter(Boolean).join(' ')
}

/* Returns { value: { first_name, middle_initial, last_name, suffix, display_name } } or { error }. */
export function cleanName(body) {
  const first = tidy(body?.first_name)
  const last = tidy(body?.last_name)
  const initial = tidy(body?.middle_initial).replace(/\.+$/, '').toUpperCase()
  const suffix = tidy(body?.suffix)

  if (!first || !last) return { error: 'First name and last name are required.' }
  if (first.length > NAME_PART_MAX || last.length > NAME_PART_MAX) {
    return { error: `First and last name must be ${NAME_PART_MAX} characters or fewer.` }
  }
  if (initial && !/^\p{L}{1,3}$/u.test(initial)) return { error: 'The middle initial must be 1 to 3 letters.' }
  if (suffix.length > 10) return { error: 'The suffix must be 10 characters or fewer.' }

  const value = { first_name: first, middle_initial: initial, last_name: last, suffix }
  return { value: { ...value, display_name: fullName(value) } }
}

const cleanUsername = (u) => tidy(u).toLowerCase()

/* Role and branch go together: managers and handlers need a branch, corporate admins have none. */
function cleanRoleBranch(role, branchId) {
  if (!ROLES.includes(role)) return { error: 'Choose a role: manager, handler or corporate admin.' }
  if (role === 'super') return { value: { role, branch_id: null } }
  const id = Number(branchId)
  if (!Number.isInteger(id) || id <= 0) return { error: 'Managers and handlers must be assigned to a branch.' }
  return { value: { role, branch_id: id } }
}

/* POST /admins. Returns { value } with only the recognised fields, or { error }. */
export function validateNewAccount(body) {
  const username = cleanUsername(body?.username)
  if (!username) return { error: 'Enter a username.' }
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    return { error: 'The username must be 3 to 40 letters, numbers, dots, dashes or underscores, with no spaces.' }
  }
  const pwd = passwordProblem(body?.password)
  if (pwd) return { error: pwd }
  const name = cleanName(body)
  if (name.error) return name
  const rb = cleanRoleBranch(body?.role, body?.branch_id)
  if (rb.error) return rb
  return { value: { username, password: String(body.password), ...name.value, ...rb.value } }
}

/* PATCH /admins/:id: name, role and branch. `current` is the account as it is,
   so a role change can be checked against the branch it ends up with. */
export function validateAccountUpdate(body, current) {
  const value = {}
  if (['first_name', 'middle_initial', 'last_name', 'suffix'].some((k) => body?.[k] !== undefined)) {
    const name = cleanName({ ...current, ...body })
    if (name.error) return name
    Object.assign(value, name.value)
  }
  if (body?.role !== undefined || body?.branch_id !== undefined) {
    const role = body?.role ?? current.role
    const branch = body?.branch_id !== undefined ? body.branch_id : current.branch_id
    const rb = cleanRoleBranch(role, branch)
    if (rb.error) return rb
    if (rb.value.role !== current.role) value.role = rb.value.role
    if (rb.value.branch_id !== (current.branch_id ?? null)) value.branch_id = rb.value.branch_id
  }
  if (Object.keys(value).length === 0) return { error: 'Nothing to change.' }
  return { value }
}

/* Temporary passwords on reset: random, 12 characters, and easy to read
   aloud or copy (no 0/O or 1/l/I). The person replaces it at next sign-in. */
const TEMP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
export function generateTempPassword(length = 12) {
  let out = ''
  for (let i = 0; i < length; i++) out += TEMP_CHARS[randomInt(TEMP_CHARS.length)]
  return out
}

export const reachesLockLimit = (failedCount) => Number.isInteger(failedCount) && failedCount >= MAX_FAILED_LOGINS
