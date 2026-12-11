import { createContext, useContext } from 'react'

// { account: { user, keys, stats } | null, reload(), logout() }
export const SessionContext = createContext(null)
export const useSession = () => useContext(SessionContext)
