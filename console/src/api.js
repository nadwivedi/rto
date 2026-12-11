export const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'
// What customers call: always the live server, also in the docs and curl examples
export const PUBLIC_API_URL = 'https://api.rtosarthi.com'

// Console API call with the login cookie. Resolves to the JSON body; a network failure gives
// { success: false, message }.
export const api = async (path, { method = 'GET', body } = {}) => {
  try {
    const res = await fetch(`${BACKEND_URL}/api/console${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    })
    const json = await res.json().catch(() => ({ success: false, message: `Server answered ${res.status}` }))
    if (res.status === 401 || json.blocked) window.dispatchEvent(new Event('console:logout'))
    return json
  } catch {
    return { success: false, message: 'Could not reach the server. Please check your internet and try again.' }
  }
}

export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '-'
export const maskKey = (key) => (key ? `${key.slice(0, 12)}••••••••${key.slice(-4)}` : '')
