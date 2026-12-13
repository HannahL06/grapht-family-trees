import client from './client'

// Registering does NOT log you in: the backend returns the new user but no
// tokens, so callers must call login() afterwards.
export async function register(name, email, password) {
  const { data } = await client.post('/auth/register', { name, email, password })
  return data
}

export async function login(email, password) {
  const { data } = await client.post('/auth/login', { email, password })
  localStorage.setItem('access_token', data.access_token)
  localStorage.setItem('refresh_token', data.refresh_token)
}

export async function getMe() {
  const { data } = await client.get('/me')
  return data
}

/** Fired after the name or email changes, so the header can show the new name. */
export const ACCOUNT_CHANGED = 'grapht:account-changed'

/** Change the name and/or email; resolves to the updated user. */
export async function updateMe(changes) {
  const { data } = await client.patch('/me', changes)
  window.dispatchEvent(new Event(ACCOUNT_CHANGED))
  return data
}

export async function changePassword(currentPassword, newPassword) {
  await client.post('/me/password', {
    current_password: currentPassword,
    new_password: newPassword,
  })
}

/** Permanently deletes the account and all its data, then logs out. */
export async function deleteAccount(email, password) {
  await client.delete('/me', { data: { email, password } })
  logout()
}

export function isLoggedIn() {
  return Boolean(localStorage.getItem('access_token'))
}

/** Readable message from an axios error (FastAPI puts it in `detail`). */
export function errorMessage(err) {
  const detail = err.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return 'Please check the fields and try again.'
  return 'Something went wrong. Please try again.'
}

export function logout() {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
}
