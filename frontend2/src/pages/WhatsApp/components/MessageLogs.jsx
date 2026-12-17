import React, { useState } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { ChevronLeft, ChevronRight, MessageSquareText, RefreshCw, Trash2, Loader2 } from 'lucide-react'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const TABS = [
  { key: 'all', label: 'All', active: 'bg-teal-600 text-white border-teal-600 shadow-lg shadow-teal-600/20', inactive: 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50' },
  { key: 'sent', label: 'Sent', active: 'bg-emerald-600 text-white border-emerald-600', inactive: 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50' },
  { key: 'pending', label: 'Pending', active: 'bg-amber-500 text-white border-amber-500', inactive: 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50' },
  { key: 'failed', label: 'Failed', active: 'bg-rose-600 text-white border-rose-600', inactive: 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50' },
]

const DOC_COLORS = {
  Tax: 'bg-yellow-100 text-yellow-800',
  Fitness: 'bg-blue-100 text-blue-800',
  Puc: 'bg-purple-100 text-purple-800',
  Gps: 'bg-teal-100 text-teal-800',
}

const STATUS_STYLES = {
  sent: ['bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100', 'Sent'],
  pending: ['bg-amber-50 text-amber-700 ring-1 ring-amber-100', 'Pending'],
  failed: ['bg-rose-50 text-rose-700 ring-1 ring-rose-100', 'Failed'],
}

const fmtDate = (d) => {
  const date = new Date(d)
  return {
    day: date.toLocaleDateString('en-IN'),
    time: date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
  }
}

export default function MessageLogs({ logs, loading, page, totalPages, onPageChange, onRefresh, onRemoved }) {
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(false)

  const visible = logs.filter(l => filter === 'all' || l.status === filter)
  const counts = TABS.reduce((acc, t) => ({ ...acc, [t.key]: t.key === 'all' ? logs.length : logs.filter(l => l.status === t.key).length }), {})
  const allSelected = visible.length > 0 && visible.every(l => selected.includes(l._id))

  const toggle = (id) => setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  const toggleAll = () => {
    const ids = visible.map(l => l._id)
    setSelected(prev => allSelected ? prev.filter(id => !ids.includes(id)) : [...new Set([...prev, ...ids])])
  }

  const deleteOne = async (id) => {
    if (!window.confirm('Delete this log entry?')) return
    try {
      await axios.delete(`${API_URL}/api/whatsapp/logs/${id}`, { withCredentials: true })
      toast.success('Log deleted')
      onRemoved([id])
      setSelected(prev => prev.filter(x => x !== id))
    } catch (err) {
      toast.error(`Failed to delete: ${err?.response?.data?.message || err.message}`)
    }
  }

  const deleteSelected = async () => {
    if (!selected.length) return
    if (!window.confirm(`Delete ${selected.length} selected log${selected.length === 1 ? '' : 's'}? This cannot be undone.`)) return
    setDeleting(true)
    try {
      const res = await axios.post(`${API_URL}/api/whatsapp/logs/bulk-delete`, { ids: selected }, { withCredentials: true })
      toast.success(res.data.message || 'Selected logs deleted')
      onRemoved(selected)
      setSelected([])
    } catch (err) {
      toast.error(`Failed to delete: ${err?.response?.data?.message || err.message}`)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <div className='flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5'>
        <h2 className='flex items-center gap-2 text-[15px] font-bold text-ink'><MessageSquareText aria-hidden='true' className='h-[18px] w-[18px] text-teal-600' strokeWidth={2.2} />Message log</h2>
        <div className='flex items-center gap-2'>
          {selected.length > 0 && (
            <button
              onClick={deleteSelected}
              disabled={deleting}
              className='h-9 px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-[10px] text-xs font-semibold shadow-lg shadow-rose-600/20 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60'
            >
              {deleting ? <Loader2 className='w-3.5 h-3.5 animate-spin' /> : <Trash2 className='w-3.5 h-3.5' />}
              Delete ({selected.length})
            </button>
          )}
          <button
            onClick={() => { setSelected([]); onRefresh() }}
            className='h-9 px-3 bg-white hover:bg-slate-50 rounded-[10px] text-xs font-semibold text-ink border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition flex items-center gap-1.5 cursor-pointer'
          >
            <RefreshCw className='w-3.5 h-3.5' /> Refresh
          </button>
        </div>
      </div>

      <div className='flex flex-wrap gap-2 px-4 py-3 sm:px-5'>
        {TABS.map(tab => (
          <button
            key={tab.key}
            onClick={() => { setFilter(tab.key); setSelected([]) }}
            className={`flex h-9 items-center gap-1.5 px-3 rounded-[10px] border text-xs font-semibold transition cursor-pointer ${filter === tab.key ? tab.active : tab.inactive}`}
          >
            {tab.label}
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${filter === tab.key ? 'bg-white/20' : 'bg-slate-100 text-slate-600'}`}>
              {counts[tab.key]}
            </span>
          </button>
        ))}
      </div>

      <div className='overflow-x-auto'>
        <table className='w-full text-left border-collapse min-w-[760px]'>
          <thead>
            <tr className='bg-teal-50/70'>
              <th className='py-4 pl-5 pr-2 text-center w-10'>
                <input type='checkbox' checked={allSelected} onChange={toggleAll} className='w-4 h-4 cursor-pointer accent-red-600' title='Select all' />
              </th>
              {['Created', 'Party / Mobile', 'Document', 'Message', 'Status', 'Sent at', ''].map(h => (
                <th key={h} className='whitespace-nowrap py-4 px-4 text-xs 2xl:text-[13px] font-semibold text-slate-500 uppercase tracking-wider'>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-slate-100'>
            {loading ? (
              <tr><td colSpan='8' className='py-10 text-center text-sm text-gray-400'>Loading...</td></tr>
            ) : logs.length === 0 ? (
              <tr><td colSpan='8' className='py-10 text-center text-sm text-gray-400'>No messages yet. Alerts appear here once they are queued.</td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan='8' className='py-10 text-center text-sm text-gray-400'>No {filter} messages on this page.</td></tr>
            ) : visible.map(log => {
              const created = fmtDate(log.createdAt)
              const sent = log.sentAt ? fmtDate(log.sentAt) : null
              const [statusClass, statusLabel] = STATUS_STYLES[log.status] || STATUS_STYLES.failed
              return (
                <tr key={log._id} className={`transition-colors ${selected.includes(log._id) ? 'bg-rose-50/70' : 'hover:bg-[#f5fcf9]'}`}>
                  <td className='py-3.5 pl-5 pr-2 text-center'>
                    <input type='checkbox' checked={selected.includes(log._id)} onChange={() => toggle(log._id)} className='w-4 h-4 cursor-pointer accent-red-600' />
                  </td>
                  <td className='py-3 px-4 whitespace-nowrap'>
                    <div className='text-sm text-gray-800 font-medium'>{created.day}</div>
                    <div className='text-xs text-gray-500'>{created.time}</div>
                  </td>
                  <td className='py-3 px-4'>
                    <div className='text-sm text-ink font-bold'>{log.ownerName || 'Unknown party'}</div>
                    <div className='text-xs text-gray-500'>{log.targetNumber}</div>
                  </td>
                  <td className='py-3 px-4'>
                    <span className={`px-2 py-0.5 rounded-lg text-xs font-semibold ${DOC_COLORS[log.documentType] || 'bg-pink-100 text-pink-800'}`}>
                      {log.documentType}
                    </span>
                  </td>
                  <td className='py-3 px-4 text-xs text-gray-500 max-w-[240px]'>
                    <div className='truncate' title={log.messageBody}>{log.messageBody}</div>
                  </td>
                  <td className='py-3 px-4'>
                    <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${statusClass}`}>{statusLabel}</span>
                    {log.errorReason && (
                      <div className={`text-[10px] mt-1 max-w-[160px] truncate ${log.status === 'pending' ? 'text-amber-600' : 'text-red-500'}`} title={log.errorReason}>
                        {log.errorReason}
                      </div>
                    )}
                  </td>
                  <td className='py-3 px-4 whitespace-nowrap'>
                    {sent ? (
                      <>
                        <div className='text-sm text-gray-800 font-medium'>{sent.day}</div>
                        <div className='text-xs text-gray-500'>{sent.time}</div>
                      </>
                    ) : <span className='text-xs text-gray-400'>—</span>}
                  </td>
                  <td className='py-3 px-4 text-center'>
                    <button onClick={() => deleteOne(log._id)} className='flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-rose-500 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer' title='Delete'>
                      <Trash2 className='w-4 h-4' />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className='flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 border-t border-slate-100'>
          <span className='text-sm text-slate-500'>Page <b className='text-ink'>{page}</b> of <b className='text-ink'>{totalPages}</b></span>
          <div className='flex gap-2'>
            <button
              onClick={() => { setSelected([]); onPageChange(page - 1) }}
              disabled={page <= 1}
              aria-label='Previous page'
              className='flex h-10 min-w-10 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'
            ><ChevronLeft className='h-4 w-4' />Previous</button>
            <button
              onClick={() => { setSelected([]); onPageChange(page + 1) }}
              disabled={page >= totalPages}
              aria-label='Next page'
              className='flex h-10 min-w-10 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'
            >Next<ChevronRight className='h-4 w-4' /></button>
          </div>
        </div>
      )}
    </div>
  )
}
