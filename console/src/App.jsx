import { useCallback, useEffect, useMemo, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { api } from './api'
import { SessionContext } from './session'
import Layout from './components/Layout'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Overview from './pages/Overview'
import Keys from './pages/Keys'
import Sandbox from './pages/Sandbox'
import Calls from './pages/Calls'
import Billing from './pages/Billing'
import Docs from './pages/Docs'
import Settings from './pages/Settings'

const App = () => {
  // undefined: still checking the login; null: logged out
  const [account, setAccount] = useState(undefined)

  const reload = useCallback(async () => {
    const json = await api('/me')
    setAccount(json.success ? json.data : null)
    return json.success
  }, [])

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' })
    setAccount(null)
  }, [])

  useEffect(() => {
    api('/me').then((json) => setAccount(json.success ? json.data : null))
    const out = () => setAccount(null)
    window.addEventListener('console:logout', out)
    return () => window.removeEventListener('console:logout', out)
  }, [reload])

  const session = useMemo(() => ({ account, reload, logout }), [account, reload, logout])

  if (account === undefined) {
    return <div className='min-h-screen flex items-center justify-center text-sm text-gray-500'>Loading…</div>
  }

  return (
    <SessionContext.Provider value={session}>
      <BrowserRouter>
        <Routes>
          {account ? (
            <Route element={<Layout />}>
              <Route index element={<Overview />} />
              <Route path='keys' element={<Keys />} />
              <Route path='sandbox' element={<Sandbox />} />
              <Route path='calls' element={<Calls />} />
              <Route path='billing' element={<Billing />} />
              <Route path='docs' element={<Docs />} />
              <Route path='settings' element={<Settings />} />
              <Route path='*' element={<Navigate to='/' replace />} />
            </Route>
          ) : (
            <>
              <Route path='/login' element={<Login />} />
              <Route path='/signup' element={<Signup />} />
              <Route path='*' element={<Navigate to='/login' replace />} />
            </>
          )}
        </Routes>
      </BrowserRouter>
    </SessionContext.Provider>
  )
}

export default App
