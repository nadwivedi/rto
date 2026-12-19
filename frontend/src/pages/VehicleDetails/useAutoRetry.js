import { useEffect, useState } from 'react'

// Auto retry on / off, remembered in this browser and shared by Single and Bulk search
const AUTO_RETRY_KEY = 'rcAutoRetry'
export const useAutoRetrySetting = () => {
  const [on, setOn] = useState(() => localStorage.getItem(AUTO_RETRY_KEY) !== 'off')
  useEffect(() => {
    // Keep Single and Bulk in step when one of them changes it
    const sync = () => setOn(localStorage.getItem(AUTO_RETRY_KEY) !== 'off')
    window.addEventListener('rc-auto-retry', sync)
    return () => window.removeEventListener('rc-auto-retry', sync)
  }, [])
  const set = (value) => {
    localStorage.setItem(AUTO_RETRY_KEY, value ? 'on' : 'off')
    setOn(value)
    window.dispatchEvent(new Event('rc-auto-retry'))
  }
  return [on, set]
}
