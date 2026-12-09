import axios from 'axios'

// All calls go to /api/..., which the Vite dev proxy forwards to FastAPI.
const client = axios.create({ baseURL: '/api' })

// Attach the login token to every request that has one.
client.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// A wrong password (401) or taken email (400) on these two endpoints is an
// expected result the page has to show, so it must not trigger the
// refresh or the "session expired" redirect below.
const AUTH_FORM_PATHS = ['/auth/login', '/auth/register']

function endSession() {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
  if (window.location.pathname !== '/login') {
    window.location.assign('/login')
  }
}

// The refresh in progress, if any. Several requests can fail with 401 at
// once (a page loads the tree, the graph and a person together when the
// access token has expired); they all wait for this one refresh instead of
// each sending their own.
let refreshing = null

/** Swap the stored refresh token for a new access token; resolves to it. */
function refreshAccessToken() {
  if (!refreshing) {
    const refreshToken = localStorage.getItem('refresh_token')
    // Plain axios, not `client`: a 401 from the refresh call itself must not
    // run the interceptor below and try to refresh again.
    refreshing = (
      refreshToken
        ? axios.post('/api/auth/refresh', { refresh_token: refreshToken })
        : Promise.reject(new Error('No refresh token'))
    )
      .then(({ data }) => {
        localStorage.setItem('access_token', data.access_token)
        return data.access_token
      })
      .finally(() => {
        refreshing = null
      })
  }
  return refreshing
}

// Access tokens last an hour. On a 401 from any other call, get a new one
// with the refresh token (valid 7 days) and send the request again, so an
// expired token doesn't log you out mid-edit. Only when that fails too (no
// refresh token, or it has expired) is the session over: clear the tokens
// and go to /login.
client.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config
    const url = config?.url ?? ''
    const isAuthForm = AUTH_FORM_PATHS.some((path) => url.startsWith(path))
    if (error.response?.status !== 401 || isAuthForm || !config) {
      return Promise.reject(error)
    }
    // Already retried with a fresh token and still refused: don't loop.
    if (config._retried) {
      endSession()
      return Promise.reject(error)
    }
    let token
    try {
      token = await refreshAccessToken()
    } catch {
      endSession()
      return Promise.reject(error)
    }
    config._retried = true
    config.headers.Authorization = `Bearer ${token}`
    return client(config)
  },
)

export default client
