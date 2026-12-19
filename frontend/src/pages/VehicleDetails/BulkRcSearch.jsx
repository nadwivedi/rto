import React, { useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import * as XLSX from 'xlsx'
import { toast } from 'react-toastify'
import {
  Upload,
  Play,
  Square,
  RotateCcw,
  Download,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Clock,
  Database,
  Eye,
  FileSpreadsheet,
  ListChecks,
  Settings2,
  X
} from 'lucide-react'

import { useAutoRetrySetting } from './useAutoRetry'
import AutoRetrySwitch from './AutoRetrySwitch'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// ── Vehicle number rules (same as backend/utils/vehicleNumber.js) ──
const STATE_CODES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN', 'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
  'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY', 'RJ', 'SK', 'TG', 'TN', 'TR', 'TS', 'UA', 'UK', 'UP', 'WB'
])
const STANDARD_VNO = /^([A-Z]{2})(\d{1,2})[A-Z]{0,3}\d{4}$/
const BH_VNO = /^\d{2}BH\d{4}[A-Z]{1,2}$/
const cleanVno = (s) => String(s ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
const isValidVno = (vno) => {
  if (!vno || vno.length > 10) return false
  if (BH_VNO.test(vno)) return true
  const m = STANDARD_VNO.exec(vno)
  if (!m) return false
  if (!STATE_CODES.has(m[1])) return false
  if (m[2].length === 1 && m[1] !== 'DL') return false
  return true
}

const MAX_BULK = 500
const TRIES_KEY = 'rcBulkRetryTries'
// Wait before attempt 2, 3, 4... (the RTO API often answers a few seconds later)
const RETRY_DELAYS_MS = [4000, 10000, 20000, 30000, 45000]
const REQUEST_TIMEOUT_MS = 90000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Header names that hold the vehicle number (compared without spaces / dots / underscores)
const VNO_HEADERS = new Set([
  'vehiclenumber', 'vehicleno', 'vehicle', 'vehno', 'vehnumber', 'vno', 'vehiclenum', 'regno', 'regnno', 'regnumber',
  'registrationno', 'registrationnumber', 'vehicleregno', 'vehicleregnno', 'vehicleregistrationno', 'vehicleregistrationnumber',
  'rcno', 'rcnumber', 'number', 'numberplate', 'gadino', 'gaadino', 'vahanno', 'vehicleregnumber'
])
const normHeader = (h) => String(h ?? '').toLowerCase().replace(/[^a-z]/g, '')

/**
 * Pulls vehicle numbers out of free text: one per line, or separated by commas / semicolons / tabs.
 * "CG 04 AB 1234" on its own line is one number; "CG04AB1234 CG04AB1235" on one line is two.
 */
const extractFromText = (text) => {
  const out = []
  const invalid = []
  String(text || '')
    .split(/[\n\r,;\t|]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((chunk) => {
      const whole = cleanVno(chunk)
      if (isValidVno(whole)) return out.push(whole)
      const parts = chunk.split(/\s+/).map(cleanVno).filter(Boolean)
      const good = parts.filter(isValidVno)
      if (good.length) out.push(...good)
      else if (whole) invalid.push(chunk)
    })
  return { numbers: out, invalid }
}

/**
 * Reads every sheet of an Excel / CSV file. If a sheet has a "Vehicle Number" style column
 * only that column is read; otherwise every cell that looks like a vehicle number is taken.
 */
const extractFromWorkbook = (wb) => {
  const numbers = []
  const invalid = []
  let usedColumn = null
  wb.SheetNames.forEach((name) => {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: false })
    if (!rows.length) return
    let headerRow = -1
    let col = -1
    for (let r = 0; r < Math.min(rows.length, 10) && col < 0; r++) {
      const idx = (rows[r] || []).findIndex((c) => VNO_HEADERS.has(normHeader(c)))
      if (idx >= 0) {
        headerRow = r
        col = idx
      }
    }
    if (col >= 0) {
      usedColumn = usedColumn || String(rows[headerRow][col]).trim()
      rows.slice(headerRow + 1).forEach((row) => {
        const raw = String(row?.[col] ?? '').trim()
        if (!raw) return
        const v = cleanVno(raw)
        if (isValidVno(v)) numbers.push(v)
        else invalid.push(raw)
      })
    } else {
      rows.forEach((row) =>
        (row || []).forEach((cell) => {
          const v = cleanVno(cell)
          if (v.length >= 6 && isValidVno(v)) numbers.push(v)
        })
      )
    }
  })
  return { numbers, invalid, usedColumn }
}

const STATUS_META = {
  queued: { label: 'Queued', tone: 'bg-slate-100 text-slate-600 ring-slate-200', icon: Clock },
  searching: { label: 'Searching', tone: 'bg-blue-50 text-blue-700 ring-blue-200', icon: RefreshCw, spin: true },
  waiting: { label: 'Auto retry', tone: 'bg-amber-50 text-amber-700 ring-amber-200', icon: RotateCcw },
  success: { label: 'Success', tone: 'bg-emerald-50 text-emerald-700 ring-emerald-200', icon: CheckCircle2 },
  saved: { label: 'Saved (free)', tone: 'bg-teal-50 text-teal-700 ring-teal-200', icon: Database },
  notfound: { label: 'Not found', tone: 'bg-orange-50 text-orange-700 ring-orange-200', icon: AlertTriangle },
  failed: { label: 'Failed', tone: 'bg-rose-50 text-rose-700 ring-rose-200', icon: XCircle },
  invalid: { label: 'Invalid no.', tone: 'bg-rose-50 text-rose-700 ring-rose-200', icon: XCircle },
  stopped: { label: 'Stopped', tone: 'bg-slate-100 text-slate-500 ring-slate-200', icon: Square }
}
const DONE = new Set(['success', 'saved', 'notfound', 'failed', 'invalid', 'stopped'])
const OK = new Set(['success', 'saved'])

const StatusChip = ({ item }) => {
  const meta = STATUS_META[item.status] || STATUS_META.queued
  const Icon = meta.icon
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${meta.tone}`}>
      <Icon className={`h-3 w-3 ${meta.spin ? 'animate-spin' : ''}`} />
      {meta.label}
      {item.status === 'waiting' && ` · try ${item.attempts + 1}`}
      {item.status === 'searching' && item.attempts > 1 && ` · try ${item.attempts}`}
    </span>
  )
}

const isPast = (d) => {
  if (!d || d === 'NA') return false
  const t = new Date(d)
  return !isNaN(t.getTime()) && t < new Date()
}
const DateCell = ({ value }) => (
  <span className={!value || value === 'NA' ? 'text-slate-300' : isPast(value) ? 'font-semibold text-rose-600' : 'text-slate-700'}>
    {value && value !== 'NA' ? value : '—'}
  </span>
)

/**
 * Bulk RC search: paste numbers or upload an Excel / CSV, then every vehicle is looked up one after another
 * (a few at a time) through the normal /lookup endpoint. A failed lookup (RTO server busy, timeout, not found)
 * is put back in the queue and tried again automatically after a short wait. Failed and not-found lookups do not
 * use a search, so retries are free; before every retry the user's saved history is checked first, so a vehicle
 * whose earlier attempt did reach the RTO is shown as Success and never charged twice.
 */
const BulkRcSearch = ({ quota, setQuota, onView, onDone }) => {
  const [input, setInput] = useState('')
  const [items, setItems] = useState([])
  const [running, setRunning] = useState(false)
  const [autoRetry, setAutoRetry] = useAutoRetrySetting()
  const [retryTries, setRetryTries] = useState(() => Number(localStorage.getItem(TRIES_KEY)) || 4)
  useEffect(() => localStorage.setItem(TRIES_KEY, String(retryTries)), [retryTries])
  const maxAttempts = autoRetry ? retryTries : 1
  const [parallel, setParallel] = useState(2)
  const [useSaved, setUseSaved] = useState(true)
  const [filter, setFilter] = useState('all')
  const [fileInfo, setFileInfo] = useState(null)
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef(null)

  // Workers read/write through refs so a running batch never sees stale state
  const itemsRef = useRef([])
  const stopRef = useRef(false)
  const runStartRef = useRef(0)
  const settingsRef = useRef({ maxAttempts, useSaved })
  settingsRef.current = { maxAttempts, useSaved }

  const commit = (next) => {
    itemsRef.current = next
    setItems(next)
  }
  const patch = (vno, changes) => {
    commit(itemsRef.current.map((it) => (it.vno === vno ? { ...it, ...changes } : it)))
  }

  // Leaving the page mid-run loses the queue: ask first
  useEffect(() => {
    if (!running) return
    const h = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [running])

  const addNumbers = (numbers, invalidRaw = [], source = 'list') => {
    const existing = new Set(itemsRef.current.map((i) => i.vno))
    const fresh = []
    let dupes = 0
    numbers.forEach((n) => {
      if (existing.has(n)) return dupes++
      existing.add(n)
      fresh.push({ vno: n, status: 'queued', attempts: 0 })
    })
    const room = MAX_BULK - itemsRef.current.length
    const accepted = fresh.slice(0, Math.max(0, room))
    const badRows = invalidRaw
      .map((raw) => ({ vno: cleanVno(raw) || String(raw), status: 'invalid', attempts: 0, message: 'Not a valid registration number' }))
      .filter((r) => r.vno && !existing.has(r.vno))
      .slice(0, 100)
    commit([...itemsRef.current, ...accepted, ...badRows])
    const parts = [`${accepted.length} vehicle${accepted.length === 1 ? '' : 's'} added from ${source}`]
    if (dupes) parts.push(`${dupes} duplicate${dupes === 1 ? '' : 's'} skipped`)
    if (badRows.length) parts.push(`${badRows.length} invalid`)
    if (fresh.length > accepted.length) parts.push(`${fresh.length - accepted.length} over the ${MAX_BULK} limit left out`)
    if (accepted.length) toast.success(parts.join(' · '))
    else toast.warn(parts.join(' · '))
  }

  const handleAddText = () => {
    const { numbers, invalid } = extractFromText(input)
    if (!numbers.length && !invalid.length) return toast.warn('Paste or type at least one vehicle number')
    addNumbers(numbers, invalid, 'the list')
    setInput('')
  }

  const handleFile = async (file) => {
    if (!file) return
    try {
      const buf = await file.arrayBuffer()
      let result
      if (/\.txt$/i.test(file.name)) {
        result = extractFromText(new TextDecoder().decode(buf))
      } else {
        result = extractFromWorkbook(XLSX.read(buf, { type: 'array' }))
      }
      setFileInfo({ name: file.name, column: result.usedColumn || null, found: result.numbers.length })
      if (!result.numbers.length && !result.invalid?.length) {
        toast.error('No vehicle numbers found. Add a column named "Vehicle Number" (or vehicleNumber / Reg No).')
        return
      }
      addNumbers(result.numbers, result.invalid || [], file.name)
    } catch (err) {
      console.error('Bulk file read error:', err)
      toast.error('Could not read this file. Use .xlsx, .xls, .csv or .txt')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([['vehicleNumber'], ['CG04AB1234'], ['MH12DE5678']])
    ws['!cols'] = [{ wch: 18 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Vehicles')
    XLSX.writeFile(wb, 'bulk-rc-search-template.xlsx')
  }

  // Saved record from the user's own history (no API call, no search used)
  const findSaved = async (vno, onlyAfter = 0) => {
    try {
      const chk = await axios.get(`${API_URL}/api/vehicle-info/history/check/${encodeURIComponent(vno)}`, { withCredentials: true })
      if (!chk.data?.found) return null
      if (onlyAfter && new Date(chk.data.data.lastSearchedAt).getTime() < onlyAfter) return null
      const full = await axios.get(`${API_URL}/api/vehicle-info/history/${chk.data.data._id}`, { withCredentials: true })
      return full.data?.success && full.data.data ? { data: full.data.data, historyId: chk.data.data._id } : null
    } catch {
      return null
    }
  }

  const scheduleRetryOrFail = (item, attempts, status, message) => {
    if (attempts < settingsRef.current.maxAttempts && !stopRef.current) {
      const wait = RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)]
      patch(item.vno, { status: 'waiting', attempts, message, retryAt: Date.now() + wait })
    } else {
      patch(item.vno, { status, attempts, message, retryAt: undefined })
    }
  }

  const processOne = async (item) => {
    const attempts = (item.attempts || 0) + 1
    patch(item.vno, { status: 'searching', attempts, retryAt: undefined })

    // 1st attempt: use the saved copy if the user picked that. Later attempts: an earlier attempt of this run may
    // have reached the RTO after all (reply lost / timed out) - then it is in history and counts as Success.
    if (attempts === 1 && settingsRef.current.useSaved) {
      const saved = await findSaved(item.vno)
      if (saved) return patch(item.vno, { status: 'saved', data: saved.data, historyId: saved.historyId, message: 'Already in your history, no search used' })
    } else if (attempts > 1) {
      const saved = await findSaved(item.vno, runStartRef.current)
      if (saved) return patch(item.vno, { status: 'success', data: saved.data, historyId: saved.historyId, message: `Found on attempt ${attempts}` })
    }

    try {
      const res = await axios.get(`${API_URL}/api/vehicle-info/lookup?vno=${encodeURIComponent(item.vno)}`, {
        withCredentials: true,
        timeout: REQUEST_TIMEOUT_MS
      })
      if (res.data?.success && res.data.data) {
        if (res.data.rcSearchLimit !== undefined) {
          setQuota({
            rcDetailsEnabled: true,
            rcSearchLimit: res.data.rcSearchLimit,
            rcSearchCount: res.data.rcSearchCount,
            rcSearchRemaining: res.data.rcSearchRemaining,
            limitExhausted: res.data.rcSearchRemaining <= 0
          })
        }
        return patch(item.vno, {
          status: 'success',
          data: res.data.data,
          historyId: res.data.historyMeta?._id,
          message: attempts > 1 ? `Found on attempt ${attempts}` : 'Live from RTO'
        })
      }
      return scheduleRetryOrFail(item, attempts, 'failed', res.data?.message || 'No details returned')
    } catch (err) {
      const status = err.response?.status
      const body = err.response?.data || {}
      const msg = body.message || body.error || (err.code === 'ECONNABORTED' ? 'Timed out' : err.message) || 'Request failed'

      if (body.limitExhausted) {
        stopRef.current = true
        setQuota((q) => ({ ...q, rcSearchRemaining: 0, limitExhausted: true }))
        toast.error('Search limit used up. Bulk search stopped.')
        return patch(item.vno, { status: 'queued', attempts: attempts - 1, message: 'Search limit used up' })
      }
      if (status === 401 || status === 403) {
        stopRef.current = true
        toast.error(msg)
        return patch(item.vno, { status: 'failed', attempts, message: msg })
      }
      if (/invalid vehicle number/i.test(msg) || status === 400) {
        return patch(item.vno, { status: 'invalid', attempts, message: msg })
      }
      // 404 = RTO had no record this time; 5xx / 503 / timeout / network = server trouble. Both are retried.
      return scheduleRetryOrFail(item, attempts, status === 404 ? 'notfound' : 'failed', msg)
    }
  }

  const nextJob = () => {
    const now = Date.now()
    return itemsRef.current.find((i) => i.status === 'queued') || itemsRef.current.find((i) => i.status === 'waiting' && i.retryAt <= now)
  }

  const worker = async () => {
    while (!stopRef.current) {
      const job = nextJob()
      if (job) {
        // Claim it at once so two workers never take the same vehicle
        patch(job.vno, { status: 'searching' })
        await processOne(job)
        continue
      }
      if (!itemsRef.current.some((i) => i.status === 'waiting')) return
      await sleep(500)
    }
  }

  const start = async () => {
    const pending = itemsRef.current.filter((i) => i.status === 'queued' || i.status === 'waiting')
    if (!pending.length) return toast.info('Nothing to search. Add vehicles or use Retry failed.')
    if (quota.rcSearchRemaining <= 0 && !useSaved) return toast.error('Search limit used up')
    if (pending.length > quota.rcSearchRemaining) {
      toast.warn(`${pending.length} vehicles queued but only ${quota.rcSearchRemaining} searches left. Saved vehicles are free; the rest stop when the limit runs out.`)
    }
    stopRef.current = false
    runStartRef.current = Date.now() - 1000
    setRunning(true)
    // Waiting rows from an earlier run can go straight away
    commit(itemsRef.current.map((i) => (i.status === 'waiting' ? { ...i, retryAt: 0 } : i)))
    await Promise.all(Array.from({ length: parallel }, () => worker()))
    // Rows left mid-retry when stopped go back to the queue
    commit(itemsRef.current.map((i) => (i.status === 'searching' || i.status === 'waiting' ? { ...i, status: 'queued', retryAt: undefined } : i)))
    setRunning(false)
    const list = itemsRef.current
    const ok = list.filter((i) => OK.has(i.status)).length
    const bad = list.filter((i) => i.status === 'failed' || i.status === 'notfound').length
    if (!stopRef.current) toast.success(`Bulk search finished: ${ok} found${bad ? `, ${bad} not found / failed` : ''}`)
    onDone?.()
  }

  const stop = () => {
    stopRef.current = true
    toast.info('Stopping after the searches in progress…')
  }

  const retryFailed = () => {
    commit(itemsRef.current.map((i) => (i.status === 'failed' || i.status === 'notfound' || i.status === 'stopped' ? { ...i, status: 'queued', attempts: 0, message: undefined } : i)))
  }

  const removeItem = (vno) => commit(itemsRef.current.filter((i) => i.vno !== vno))
  const clearAll = () => {
    if (running) return
    if (items.length && !window.confirm('Clear the whole bulk list?')) return
    commit([])
    setFileInfo(null)
  }

  const exportExcel = () => {
    const rows = items.map((i) => {
      const d = i.data || {}
      return {
        'Vehicle No': i.vno,
        Result: STATUS_META[i.status]?.label || i.status,
        Attempts: i.attempts || 0,
        Owner: d.OWNER_NAME || '',
        'Father / Husband': d.F_NAME || '',
        Mobile: d.MOBILE_NO || '',
        'Maker / Model': [d.MAKER_DESC, d.MAKER_MODEL].filter(Boolean).join(' '),
        Class: d.VEHICLE_CLASS || '',
        Fuel: d.FUEL_DESC || '',
        'Reg Date': d.REGN_DT || '',
        'Reg Upto': d.REGN_UPTO || '',
        RTO: d.REGISTERED_AT || '',
        'Chassis No': d.CHASI_NO || '',
        'Engine No': d.ENG_NO || '',
        'Insurance Co': d.INSURANCE_COMP || '',
        'Policy No': d.INS_POLICY_NO || d.POLICY_NO || '',
        'Insurance Upto': d.INSURANCE_UPTO || '',
        'Fitness Upto': d.FIT_UPTO || '',
        'Tax Upto': d.TAX_UPTO || '',
        'PUC Upto': d.PUCC_UPTO || d.PUC_UPTO || '',
        'State Permit Upto': d.PERMIT_VALID_UPTO || '',
        'National Permit Upto': d.RC_NP_UPTO || '',
        Financer: d.FINANCER_DETAILS || '',
        Address: d.PRESENT_ADDRESS || d.PERMANENT_ADDRESS || '',
        Message: OK.has(i.status) ? '' : i.message || ''
      }
    })
    const ws = XLSX.utils.json_to_sheet(rows)
    ws['!cols'] = Object.keys(rows[0] || { a: 1 }).map((k) => ({ wch: Math.max(12, Math.min(40, k.length + 4)) }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'RC Results')
    XLSX.writeFile(wb, `bulk-rc-results-${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  const counts = useMemo(() => {
    const c = { total: items.length, ok: 0, failed: 0, pending: 0, invalid: 0, retried: 0 }
    items.forEach((i) => {
      if (OK.has(i.status)) c.ok++
      else if (i.status === 'failed' || i.status === 'notfound' || i.status === 'stopped') c.failed++
      else if (i.status === 'invalid') c.invalid++
      else c.pending++
      if (OK.has(i.status) && i.attempts > 1) c.retried++
    })
    return c
  }, [items])
  const doneCount = items.filter((i) => DONE.has(i.status)).length
  const progress = items.length ? Math.round((doneCount / items.length) * 100) : 0

  const shown = items.filter((i) =>
    filter === 'all' ? true : filter === 'ok' ? OK.has(i.status) : filter === 'failed' ? ['failed', 'notfound', 'invalid', 'stopped'].includes(i.status) : !DONE.has(i.status)
  )

  const tabBtn = (key, label, n, tone) => (
    <button
      key={key}
      onClick={() => setFilter(key)}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
        filter === key ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
      }`}
    >
      {label}
      <span className={`rounded-full px-1.5 text-[10px] ${filter === key ? 'bg-white/20' : tone}`}>{n}</span>
    </button>
  )

  return (
    <div className="space-y-4">
      {/* ── Input ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <section className="rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ListChecks className="h-4 w-4 text-blue-600" />
              Paste vehicle numbers
            </h3>
            <span className="text-[11px] text-slate-400">One per line, or separated by commas</span>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            rows={6}
            disabled={running}
            placeholder={'CG04AB1234\nMH12DE5678\nDL1CAB1234'}
            className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2.5 font-mono text-sm uppercase tracking-wider text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-blue-600 focus:bg-white focus:ring-4 focus:ring-blue-600/10 disabled:opacity-60"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              {input.trim() ? `${extractFromText(input).numbers.length} valid number(s) detected` : `Up to ${MAX_BULK} vehicles per batch`}
            </span>
            <button
              onClick={handleAddText}
              disabled={running || !input.trim()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ListChecks className="h-4 w-4" />
              Add to list
            </button>
          </div>
        </section>

        <section className="flex flex-col rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200 lg:col-span-2">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Upload Excel / CSV
          </h3>
          <label
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              if (!running) handleFile(e.dataTransfer.files?.[0])
            }}
            className={`flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-3 py-5 text-center transition ${
              dragOver ? 'border-emerald-500 bg-emerald-50' : 'border-slate-300 bg-slate-50/50 hover:border-emerald-400 hover:bg-emerald-50/40'
            } ${running ? 'pointer-events-none opacity-60' : ''}`}
          >
            <Upload className="mb-1.5 h-6 w-6 text-emerald-600" />
            <span className="text-sm font-semibold text-slate-800">Drop file or click to choose</span>
            <span className="mt-0.5 text-[11px] text-slate-500">
              Reads the <b className="font-mono">vehicleNumber</b> column (or Vehicle No / Reg No)
            </span>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
          </label>
          {fileInfo && (
            <p className="mt-2 truncate text-[11px] text-slate-600">
              <b>{fileInfo.name}</b> · {fileInfo.found} found{fileInfo.column ? ` in column "${fileInfo.column}"` : ' (scanned all cells)'}
            </p>
          )}
          <button onClick={downloadTemplate} className="mt-2 cursor-pointer self-start text-[11px] font-semibold text-blue-700 hover:underline">
            Download sample Excel
          </button>
        </section>
      </div>

      {/* ── Run bar ── */}
      {items.length > 0 && (
        <section className="rounded-2xl bg-white shadow-xs ring-1 ring-slate-200">
          <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="Total" value={counts.total} tone="text-slate-900" />
              <Stat label="Success" value={counts.ok} tone="text-emerald-600" sub={counts.retried ? `${counts.retried} after auto retry` : null} />
              <Stat label="Failed / not found" value={counts.failed + counts.invalid} tone="text-rose-600" />
              <Stat label="Pending" value={counts.pending} tone="text-blue-600" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {running ? (
                <button onClick={stop} className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white transition hover:bg-rose-700">
                  <Square className="h-4 w-4" />
                  Stop
                </button>
              ) : (
                <button
                  onClick={start}
                  disabled={!counts.pending}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:from-blue-700 hover:to-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" />
                  {doneCount > 0 && counts.pending ? 'Continue' : `Start bulk search (${counts.pending})`}
                </button>
              )}
              <button
                onClick={retryFailed}
                disabled={running || !counts.failed}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
                Retry failed
              </button>
              <button
                onClick={exportExcel}
                disabled={!doneCount}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4 text-emerald-600" />
                Excel
              </button>
              <button
                onClick={clearAll}
                disabled={running}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                title="Clear list"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Progress */}
          <div className="px-4 pb-3">
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="flex h-full">
                <div className="bg-emerald-500 transition-all" style={{ width: `${items.length ? (counts.ok / items.length) * 100 : 0}%` }} />
                <div className="bg-rose-400 transition-all" style={{ width: `${items.length ? ((counts.failed + counts.invalid) / items.length) * 100 : 0}%` }} />
              </div>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                {progress}% done{running ? ' · searching…' : ''} · {quota.rcSearchRemaining} searches left
              </span>
              <span className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <Settings2 className="h-3 w-3" />
                  <AutoRetrySwitch on={autoRetry} onChange={setAutoRetry} disabled={running} />
                  {autoRetry && (
                    <select
                      value={retryTries}
                      disabled={running}
                      onChange={(e) => setRetryTries(Number(e.target.value))}
                      className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[11px] text-slate-700"
                      title="Tries per vehicle"
                    >
                      {[2, 3, 4, 5, 6].map((n) => (
                        <option key={n} value={n}>
                          {n} tries
                        </option>
                      ))}
                    </select>
                  )}
                </span>
                <span className="inline-flex items-center gap-1">
                  At a time
                  <select
                    value={parallel}
                    disabled={running}
                    onChange={(e) => setParallel(Number(e.target.value))}
                    className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[11px] text-slate-700"
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1" title="If a vehicle is already in your history, use that copy (no search used)">
                  <input type="checkbox" checked={useSaved} disabled={running} onChange={(e) => setUseSaved(e.target.checked)} className="h-3 w-3 accent-blue-600" />
                  Use saved copy (free)
                </label>
              </span>
            </div>
          </div>

          {/* Filter tabs */}
          <div className="flex flex-wrap items-center gap-1 border-y border-slate-100 bg-slate-50/60 px-3 py-2">
            {tabBtn('all', 'All', counts.total, 'bg-slate-200 text-slate-700')}
            {tabBtn('ok', 'Success', counts.ok, 'bg-emerald-100 text-emerald-700')}
            {tabBtn('failed', 'Failed', counts.failed + counts.invalid, 'bg-rose-100 text-rose-700')}
            {tabBtn('pending', 'Pending', counts.pending, 'bg-blue-100 text-blue-700')}
          </div>

          {/* Results table */}
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full min-w-[860px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-white text-[11px] uppercase tracking-wide text-slate-500 shadow-[0_1px_0_#e2e8f0]">
                <tr>
                  <th className="px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Vehicle No</th>
                  <th className="px-3 py-2 font-semibold">Result</th>
                  <th className="px-3 py-2 font-semibold">Owner / Model</th>
                  <th className="px-3 py-2 font-semibold">Mobile</th>
                  <th className="px-3 py-2 font-semibold">Insurance</th>
                  <th className="px-3 py-2 font-semibold">Fitness</th>
                  <th className="px-3 py-2 font-semibold">Tax</th>
                  <th className="px-3 py-2 font-semibold">PUC</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((i) => {
                  const d = i.data || {}
                  const idx = items.indexOf(i) + 1
                  return (
                    <tr key={i.vno} className={OK.has(i.status) ? 'hover:bg-emerald-50/40' : 'hover:bg-slate-50'}>
                      <td className="px-3 py-2 text-slate-400">{idx}</td>
                      <td className="px-3 py-2 font-mono font-bold tracking-wider text-slate-900">{i.vno}</td>
                      <td className="px-3 py-2">
                        <StatusChip item={i} />
                        {i.message && !OK.has(i.status) && (
                          <p className="mt-0.5 max-w-[220px] truncate text-[10px] text-slate-400" title={i.message}>
                            {i.message}
                          </p>
                        )}
                        {OK.has(i.status) && i.attempts > 1 && <p className="mt-0.5 text-[10px] text-emerald-600">after {i.attempts} tries</p>}
                      </td>
                      <td className="px-3 py-2">
                        {i.data ? (
                          <>
                            <p className="max-w-[200px] truncate font-semibold text-slate-800">{d.OWNER_NAME || 'NA'}</p>
                            <p className="max-w-[200px] truncate text-[11px] text-slate-500">{[d.MAKER_DESC, d.MAKER_MODEL].filter(Boolean).join(' ')}</p>
                          </>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-700">{d.MOBILE_NO && d.MOBILE_NO !== 'NA' ? d.MOBILE_NO : <span className="text-slate-300">—</span>}</td>
                      <td className="px-3 py-2"><DateCell value={d.INSURANCE_UPTO} /></td>
                      <td className="px-3 py-2"><DateCell value={d.FIT_UPTO} /></td>
                      <td className="px-3 py-2"><DateCell value={d.TAX_UPTO} /></td>
                      <td className="px-3 py-2"><DateCell value={d.PUCC_UPTO || d.PUC_UPTO} /></td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {i.data && (
                            <button
                              onClick={() => onView(i)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
                            >
                              <Eye className="h-3 w-3" />
                              View
                            </button>
                          )}
                          {!running && !OK.has(i.status) && (
                            <button onClick={() => removeItem(i.vno)} className="cursor-pointer rounded-md p-1 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600" title="Remove">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!shown.length && (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      Nothing here
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!items.length && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Tip icon={FileSpreadsheet} title="1. Add vehicles" text="Paste numbers or upload an Excel with a vehicleNumber column. Duplicates and wrong numbers are filtered out." />
          <Tip icon={RotateCcw} title="2. Auto retry" text="If the RTO server is busy or times out, the vehicle is tried again automatically. Failed tries don't use a search." />
          <Tip icon={Download} title="3. Export" text="See every result in one table, open any vehicle in full, and download all details to Excel." />
        </div>
      )}
    </div>
  )
}

const Stat = ({ label, value, tone, sub }) => (
  <div className="rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-slate-100">
    <p className="text-[11px] font-medium text-slate-500">{label}</p>
    <p className={`text-xl font-bold leading-tight ${tone}`}>{value}</p>
    {sub && <p className="text-[10px] text-emerald-600">{sub}</p>}
  </div>
)

const Tip = ({ icon: Icon, title, text }) => (
  <div className="flex gap-3 rounded-2xl bg-white p-4 shadow-xs ring-1 ring-slate-200">
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-500 text-white shadow-sm">
      <Icon className="h-4 w-4" />
    </span>
    <div>
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <p className="mt-0.5 text-xs text-slate-500">{text}</p>
    </div>
  </div>
)

export default BulkRcSearch
