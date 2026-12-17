import React, { useState, useEffect, useCallback } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Search, Loader2, Send, Clock } from 'lucide-react'
import useWhatsAppStatus from './useWhatsAppStatus'
import ConnectionCard from './components/ConnectionCard'
import MessageLogs from './components/MessageLogs'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'
const LOGS_REFRESH_MS = 30000

// The sidebar's own WhatsApp icon, so the heading shows the same logo
const WhatsAppIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/whatsapp').icon

const ACTION_MESSAGES = {
  connect: 'Connecting to WhatsApp...',
  cancel: 'Connection cancelled',
  stop: 'Sending paused. Your login is saved.',
  logout: 'Logged out of WhatsApp',
  'renew-qr': 'Getting a new QR code...',
}

const WhatsApp = () => {
  const { status, error: statusError, refresh: refreshStatus } = useWhatsAppStatus()
  const [busy, setBusy] = useState(null)

  const [logs, setLogs] = useState([])
  const [logsLoading, setLogsLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [todaySentCount, setTodaySentCount] = useState(0)
  const [dailyLimit, setDailyLimit] = useState(null)

  const fetchLogs = useCallback(async (p) => {
    try {
      const res = await axios.get(`${API_URL}/api/whatsapp/logs?page=${p}&limit=50`, { withCredentials: true })
      setLogs(res.data.logs || [])
      setTotalPages(res.data.totalPages || 1)
      setTodaySentCount(res.data.todaySentCount || 0)
    } catch (err) {
      console.error('[WhatsApp] Logs fetch error:', err)
    } finally {
      setLogsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLogs(page)
    const t = setInterval(() => { if (!document.hidden) fetchLogs(page) }, LOGS_REFRESH_MS)
    return () => clearInterval(t)
  }, [page, fetchLogs])

  useEffect(() => {
    axios.get(`${API_URL}/api/whatsapp-settings`, { withCredentials: true })
      .then(res => setDailyLimit(res.data?.maxMessagesPerDay ?? null))
      .catch(() => {})
  }, [])

  const doAction = async (action) => {
    setBusy(action)
    try {
      await axios.post(`${API_URL}/api/whatsapp/${action}`, {}, { withCredentials: true })
      if (ACTION_MESSAGES[action]) toast.success(ACTION_MESSAGES[action])
    } catch (err) {
      toast.error(err?.response?.data?.message || err.message)
    } finally {
      await refreshStatus()
      setBusy(null)
    }
  }

  const runCheckNow = async () => {
    setBusy('check')
    try {
      const res = await axios.post(`${API_URL}/api/whatsapp/trigger-check`, {}, { withCredentials: true })
      toast.success(res.data.message, { autoClose: 5000 })
      await Promise.all([fetchLogs(page), refreshStatus()])
    } catch (err) {
      toast.error(`Check failed: ${err?.response?.data?.message || err.message}`)
    } finally {
      setBusy(null)
    }
  }

  // Summary cards: the page's existing figures (National Permit card design, mint and teal)
  const summaryCards = [
    { key: 'sent', title: 'Sent today', value: todaySentCount, extra: dailyLimit !== null ? ` / ${dailyLimit}` : null, icon: Send },
    { key: 'waiting', title: 'Waiting', value: status?.pendingCount ?? '—', icon: Clock },
  ]

  const cardShell = 'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'

  return (
    <div className='relative isolate min-h-screen bg-canvas'>
      {/* Waves and navbar band in soft mint green and teal */}
      <PageWaves palette='mint' />
      <NavbarBand palette='mint' compact />
      <main className='mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8'>
        <PageTopBar
          current='WhatsApp'
          scope='whatsapp'
          boxedMenu
          badge='count'
          divider
          className='mb-5'
        />

        {/* Page heading, with the expiry check on the right */}
        <div className='mb-5 flex flex-wrap items-center justify-between gap-4'>
          <div className='flex min-w-0 items-center gap-4'>
            <span className='relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16'>
              <svg viewBox='0 0 64 64' aria-hidden='true' className='absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(13,148,136,0.28)]'>
                <defs>
                  <linearGradient id='waHex' x1='0' y1='0' x2='1' y2='1'>
                    <stop offset='0' stopColor='#2dd4bf' />
                    <stop offset='1' stopColor='#0f766e' />
                  </linearGradient>
                </defs>
                <path d='M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z' fill='url(#waHex)' />
              </svg>
              <WhatsAppIcon className='relative h-7 w-7 text-white sm:h-8 sm:w-8' strokeWidth={2.2} />
            </span>
            <div className='min-w-0'>
              <h1 className='text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]'>WhatsApp Automation</h1>
              <p className='mt-0.5 text-sm text-slate-500 sm:text-[17px]'>Send document expiry alerts to your clients automatically.</p>
            </div>
          </div>
          <button
            onClick={runCheckNow}
            disabled={busy === 'check'}
            className='flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-[14px] font-medium text-white shadow-lg shadow-teal-600/25 transition duration-150 hover:-translate-y-px hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-600/15 disabled:translate-y-0 disabled:opacity-60'
          >
            {busy === 'check' ? <Loader2 className='h-4 w-4 animate-spin' /> : <Search className='h-4 w-4' strokeWidth={2.2} />}
            {busy === 'check' ? 'Checking...' : 'Run expiry check now'}
          </button>
        </div>

        {statusError && !status && (
          <div className='mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'>
            Could not reach the server: {statusError}
          </div>
        )}

        {/* Summary cards: National Permit card design and size */}
        <div className='mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1340px]:grid-cols-5'>
          {summaryCards.map((c) => {
            const Icon = c.icon
            return (
              <div
                key={c.key}
                className='relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border border-emerald-100 bg-gradient-to-br from-[#f4fcf9] via-[#e8f8f2] to-[#d8f1e9] px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'
              >
                {/* soft wave in the bottom-right corner */}
                <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] text-teal-300'>
                  <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill='currentColor' fillOpacity='0.25' />
                  <path d='M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z' fill='currentColor' fillOpacity='0.35' />
                </svg>
                <span className='relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11'>
                  <Icon className='h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]' strokeWidth={2.2} />
                </span>
                <span className='relative min-w-0'>
                  <span className='block text-[13px] font-semibold leading-snug text-ink'>{c.title}</span>
                  <span className='mt-1 block whitespace-nowrap text-[22px] font-bold leading-none tracking-tight text-ink'>
                    {c.value}
                    {c.extra && <span className='text-sm font-medium text-slate-400'>{c.extra}</span>}
                  </span>
                </span>
              </div>
            )
          })}
        </div>

        {/* Connection and message log: side by side on wide screens, stacked below that so the log table has room */}
        <div className='grid grid-cols-1 items-start gap-5 2xl:grid-cols-[340px_1fr]'>
          <div className={`${cardShell} p-5`}>
            <ConnectionCard status={status} onAction={doAction} busy={busy} />
          </div>

          <div className={`${cardShell} min-w-0 overflow-hidden`}>
            <MessageLogs
              logs={logs}
              loading={logsLoading}
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              onRefresh={() => { fetchLogs(page); toast.info('Logs refreshed') }}
              onRemoved={(ids) => setLogs(prev => prev.filter(l => !ids.includes(l._id)))}
            />
          </div>
        </div>
      </main>
    </div>
  )
}

export default WhatsApp
