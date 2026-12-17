import { createContext, useContext, useEffect, useRef } from 'react'

// The current page's bell alerts, shown by the sidebar's Notifications button (state lives in the App layout).
// page: { alerts, scope, badge, latest } or null; latest is a ref holding the page's newest alerts, for click handlers.
export const NotificationsContext = createContext({ page: null, setPage: () => {} })
export const useNotifications = () => useContext(NotificationsContext)

// Hands a page's alerts to the sidebar bell while the page is on screen.
// Updates only when the alerts change, so the layout does not re-render in a loop.
export const usePageAlerts = (alerts = [], scope = 'dashboard', badge = 'count') => {
  const { setPage } = useNotifications()
  const latest = useRef(alerts)
  latest.current = alerts
  const signature = `${scope}|${badge}|${alerts.map((a) => `${a.id}~${a.title}~${a.text}~${a.tone}~${a.to || ''}`).join('|')}`
  useEffect(() => {
    setPage({ alerts: latest.current, scope, badge, latest })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, setPage])
  useEffect(() => () => setPage(null), [setPage])
}
