import { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ApiKeySaleModal from '../components/ApiKeySaleModal'
import { Pencil, Power, Trash2, Search, KeyRound, X } from 'lucide-react'
import ApiKeyDeleteModal from '../components/ApiKeyDeleteModal'
import RowMenu from '../components/RowMenu'
import ShareApiDocButton from '../components/ShareApiDocButton'
import { SHARED_PROVIDER_OPTIONS, DEFAULT_PROVIDER, providerLabel, providerOption, selectableProvider, CHASSIS_PROVIDER_OPTIONS, chassisProviderOption } from '../components/apiProviders'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'

const formatRupees = (n) => `₹${Math.abs(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN')
const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'Never'

const maskKey = (key) => (key ? `${key.slice(0, 8)}••••${key.slice(-4)}` : '')

// What a key opens (backend ApiKey.product)
const KEY_PRODUCTS = [
  { value: 'rc', label: 'Vehicle RC', note: 'Vehicle number → RC details (/api/v1/vehicle-info)' },
  { value: 'chassis', label: 'Chassis to RC', note: 'Chassis number → vehicle details (/api/v1/chassis-to-vehicle)' }
]
const EMPTY_CREATE = { name: '', contactMobile: '', contactEmail: '', userId: '', website: '', note: '', provider: DEFAULT_PROVIDER, product: 'rc', chassisProvider: 'api1' }

// Which Chassis to RC API a chassis key's calls go to ('' = the server's default)
const ChassisSourceSelect = ({ value, onChange, serverDefault }) => {
  const used = chassisProviderOption(value, serverDefault)
  return (
    <div>
      <label className='block text-xs sm:text-sm font-semibold text-gray-700 mb-1'>Chassis data source</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} className='w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent cursor-pointer'>
        <option value=''>Server default ({chassisProviderOption(serverDefault).label})</option>
        {CHASSIS_PROVIDER_OPTIONS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
      <p className='text-[11px] text-gray-400 mt-1'>
        Calls go to <code>/api/v1/chassis-to-vehicle</code>. {used.engine ? 'The customer must send the engine number too.' : 'The chassis number alone is enough.'}
      </p>
    </div>
  )
}

const Tile = ({ label, value, sub }) => (
  <div className='bg-white rounded-xl border border-gray-100 p-2.5 sm:p-4 shadow-sm'>
    <p className='text-[10px] sm:text-xs text-gray-500 font-semibold uppercase tracking-wide'>{label}</p>
    <p className='text-lg sm:text-2xl font-bold mt-0.5 sm:mt-1 tabular-nums text-gray-900'>{value}</p>
    {sub && <p className='text-[11px] text-gray-400 mt-0.5'>{sub}</p>}
  </div>
)

const th = 'px-2.5 sm:px-4 py-2 sm:py-2.5 text-[10px] sm:text-[11px] font-semibold text-gray-500 uppercase tracking-wider'
const td = 'px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs'
const inputClass =
  'w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent'
const labelClass = 'block text-xs sm:text-sm font-semibold text-gray-700 mb-1'

const ApiKeys = () => {
  const navigate = useNavigate()
  const [keys, setKeys] = useState([])
  const [totals, setTotals] = useState(null)
  // The Chassis to RC API used by chassis keys with none of their own (server CHASSIS_PROVIDER)
  const [chassisDefault, setChassisDefault] = useState('api4')
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [copiedId, setCopiedId] = useState(null)

  const [showCreate, setShowCreate] = useState(false)
  const [createForm, setCreateForm] = useState(EMPTY_CREATE)
  const [createError, setCreateError] = useState('')
  const [creating, setCreating] = useState(false)
  const [sellKey, setSellKey] = useState(null)
  const [deleteKey, setDeleteKey] = useState(null)
  const [togglingId, setTogglingId] = useState(null)
  const [switchingAll, setSwitchingAll] = useState(false)
  const [editing, setEditing] = useState(null)
  const [editError, setEditError] = useState('')
  const [saving, setSaving] = useState(false)
  const [nameQuery, setNameQuery] = useState('')
  const [keyQuery, setKeyQuery] = useState('')

  const loadKeys = useCallback(async () => {
    try {
      setError('')
      const res = await fetch(`${BACKEND_URL}/api/admin/api-keys`, { credentials: 'include' })
      const json = await res.json()
      if (!json.success) throw new Error(json.message || 'Failed to load API keys')
      // Active keys on top, switched-off keys at the bottom, newest first within each
      setKeys([...json.data].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || new Date(b.createdAt) - new Date(a.createdAt)))
      setTotals(json.totals)
      if (json.chassisDefault) setChassisDefault(json.chassisDefault)
    } catch (err) {
      setError(err.message || 'Failed to load API keys')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadKeys()
    fetch(`${BACKEND_URL}/api/admin/users?limit=1000`, { credentials: 'include' })
      .then((res) => res.json())
      .then((json) => json.success && setUsers([...json.data].sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => {})
  }, [loadKeys])

  const copyKey = async (apiKey) => {
    try {
      await navigator.clipboard.writeText(apiKey.key)
      setCopiedId(apiKey._id)
      setTimeout(() => setCopiedId(null), 1500)
    } catch {
      setError('Could not copy. Open the key to copy it by hand.')
    }
  }

  const toggleActive = async (apiKey) => {
    const on = !apiKey.active
    if (!on && !confirm(`Switch off "${apiKey.name}"? All calls with it will be refused until you switch it on again.`)) return
    try {
      setTogglingId(apiKey._id)
      setError('')
      setSuccess('')
      const res = await fetch(`${BACKEND_URL}/api/admin/api-keys/${apiKey._id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: on })
      })
      const json = await res.json()
      if (!json.success) return setError(json.message || 'Failed to update')
      setSuccess(`"${apiKey.name}" switched ${on ? 'on' : 'off'}`)
      await loadKeys()
    } catch {
      setError('Failed to update')
    } finally {
      setTogglingId(null)
    }
  }

  // Point every key at one API, e.g. all to API 3 while API 7 is down
  const switchAllProvider = async (provider) => {
    if (!confirm(`Switch ALL API keys to ${providerLabel(provider)}? Every customer's calls will go to ${providerLabel(provider)} until you change it.`)) return
    try {
      setSwitchingAll(true)
      setError('')
      setSuccess('')
      const res = await fetch(`${BACKEND_URL}/api/admin/api-keys/provider-all`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider })
      })
      const json = await res.json()
      if (!json.success) return setError(json.message || 'Failed to switch API keys')
      setSuccess(json.message)
      await loadKeys()
    } catch {
      setError('Failed to switch API keys')
    } finally {
      setSwitchingAll(false)
    }
  }

  const openEdit = (apiKey) => {
    setEditing({
      _id: apiKey._id,
      name: apiKey.name,
      contactMobile: apiKey.contactMobile || '',
      contactEmail: apiKey.contactEmail || '',
      userId: apiKey.userId?._id || '',
      provider: selectableProvider(apiKey.provider),
      // What was saved, so a Save that did not touch the data source never changes it
      savedProvider: apiKey.provider,
      product: apiKey.product || 'rc',
      chassisProvider: apiKey.chassisProvider || '',
      website: apiKey.website || '',
      note: apiKey.note || ''
    })
    setEditError('')
  }

  const saveEdit = async (e) => {
    e.preventDefault()
    if (!editing.name.trim()) return setEditError('Name cannot be empty')
    try {
      setSaving(true)
      setEditError('')
      // The product is fixed when the key is made
      const { _id, product, savedProvider, ...body } = editing
      // Only send the data source when the admin picked a different one
      if (product === 'chassis' || body.provider === selectableProvider(savedProvider)) delete body.provider
      if (product !== 'chassis') delete body.chassisProvider
      const res = await fetch(`${BACKEND_URL}/api/admin/api-keys/${_id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const json = await res.json()
      if (!json.success) return setEditError(json.message || 'Failed to update')
      setEditing(null)
      setSuccess('API key updated')
      await loadKeys()
    } catch {
      setEditError('Failed to update')
    } finally {
      setSaving(false)
    }
  }

  // Search by name (also matches mobile, email, linked user and website) and by the API key itself
  const nameTerm = nameQuery.trim().toLowerCase()
  const keyTerm = keyQuery.trim().toLowerCase()
  const filteredKeys = keys.filter((k) => {
    if (keyTerm && !String(k.key || '').toLowerCase().includes(keyTerm)) return false
    if (!nameTerm) return true
    return [k.name, k.contactMobile, k.contactEmail, k.website, k.userId?.name, k.userId?.mobile1]
      .some((v) => String(v || '').toLowerCase().includes(nameTerm))
  })
  const filtering = Boolean(nameTerm || keyTerm)

  const rowActions = (k) => [
    { label: 'Edit', icon: Pencil, onClick: () => openEdit(k) },
    {
      label: k.active ? 'Deactivate' : 'Activate',
      icon: Power,
      tone: k.active ? undefined : 'success',
      disabled: togglingId === k._id,
      onClick: () => toggleActive(k)
    },
    { label: 'Delete', icon: Trash2, tone: 'danger', onClick: () => setDeleteKey(k) }
  ]

  const handleCreate = async (e) => {
    e.preventDefault()
    if (!createForm.name.trim()) return setCreateError('Please enter a name')
    try {
      setCreating(true)
      const res = await fetch(`${BACKEND_URL}/api/admin/api-keys`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createForm)
      })
      const json = await res.json()
      if (!json.success) return setCreateError(json.message || 'Failed to create API key')
      navigate(`/api-keys/${json.data._id}`)
    } catch {
      setCreateError('Failed to create API key')
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className='max-w-[1500px] mx-auto'>
      <div className='flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2.5 sm:gap-4 mb-3 sm:mb-6'>
        <div>
          <h1 className='text-xl sm:text-3xl font-bold text-gray-800'>Vehicle API Keys</h1>
          <p className='text-xs sm:text-base text-gray-600 mt-0.5 sm:mt-1'>
            Keys you share with customers to fetch vehicle details (by vehicle number, or by chassis number on a Chassis to RC key) from their own software. Each key has its own limit.
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <ShareApiDocButton />
          <button
            onClick={() => {
              setCreateForm(EMPTY_CREATE)
              setCreateError('')
              setShowCreate(true)
            }}
            className='px-4 py-2 sm:px-5 sm:py-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 font-semibold text-sm shadow-lg shadow-indigo-200 cursor-pointer'
          >
            + New API Key
          </button>
        </div>
      </div>

      {!loading && totals?.keys - (totals?.chassisKeys || 0) > 0 && (
        <div className='mb-3 sm:mb-5 p-3 sm:p-4 bg-white rounded-xl border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5'>
          <div>
            <p className='text-sm font-semibold text-gray-800'>Vehicle data source for all Vehicle RC keys</p>
            <p className='text-xs text-gray-500 mt-0.5'>
              {formatNumber(totals.api1 || 0)} on API 1 (IDSPay mobile only) · {formatNumber(totals.api3 || 0)} on Parzival API · {formatNumber(totals.api4 || 0)} on PeriOne API (transport only) · {formatNumber(totals.api7 || 0)} on API 7 · {formatNumber(totals.api47 || 0)} on PeriOne + API 7 (transport advanced) · {formatNumber(totals.api8 || 0)} on API 8 (Surepass) · {formatNumber(totals.api9 || 0)} on API 9 (RechargeKit) · {formatNumber(totals.api10 || 0)} on API 10 (KDAPI) · {formatNumber(totals.api107 || 0)} on API 10 + API 7 (fallback) · {formatNumber(totals.api81 || 0)} on API 8 + API 1 (mobile). Switch every key at once when one API is down.
            </p>
          </div>
          <div className='flex flex-wrap gap-2'>
            {SHARED_PROVIDER_OPTIONS.map((p) => {
              const counts = { api1: totals.api1 || 0, api3: totals.api3 || 0, api4: totals.api4 || 0, api7: totals.api7 || 0, api47: totals.api47 || 0, api8: totals.api8 || 0, api9: totals.api9 || 0, api10: totals.api10 || 0, api107: totals.api107 || 0, api81: totals.api81 || 0 }
              const already = counts[p.value] === totals.keys - (totals.chassisKeys || 0)
              return (
                <button
                  key={p.value}
                  onClick={() => switchAllProvider(p.value)}
                  disabled={switchingAll || already}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${p.tag} ${p.button}`}
                >
                  {already ? `All on ${p.short}` : `Switch all to ${p.short}`}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {success && <div className='mb-5 p-4 bg-green-50 border border-green-200 rounded-xl text-green-800 text-sm font-medium'>{success}</div>}
      {error && <div className='mb-5 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm font-medium'>{error}</div>}

      {loading ? (
        <div className='h-64 bg-white rounded-xl border border-gray-100 animate-pulse' />
      ) : (
        <>
          <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mb-3 sm:mb-5'>
            <Tile label='API Keys' value={formatNumber(totals?.keys)} sub={`${formatNumber(totals?.active)} active`} />
            <Tile label='Calls Sold' value={formatNumber(totals?.soldQty)} sub={`for ${formatRupees(totals?.soldAmount)}${totals?.pendingAmount > 0 ? ` · ${formatRupees(totals.pendingAmount)} pending` : ''}`} />
            <Tile label='Calls Used' value={formatNumber(totals?.used)} sub='vehicle details returned' />
            <Tile label='Calls Today' value={formatNumber(totals?.callsToday)} sub='all calls, incl. failed' />
          </div>

          {keys.length > 0 && (
            <div className='mb-3 flex flex-col sm:flex-row sm:items-center gap-2'>
              <div className='relative flex-1'>
                <Search className='absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400' />
                <input
                  value={nameQuery}
                  onChange={(e) => setNameQuery(e.target.value)}
                  placeholder='Search by name, mobile, email or user'
                  className={`${inputClass} pl-9 bg-white`}
                />
              </div>
              <div className='relative flex-1'>
                <KeyRound className='absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400' />
                <input
                  value={keyQuery}
                  onChange={(e) => setKeyQuery(e.target.value)}
                  placeholder='Filter by API key (paste full key or part of it)'
                  className={`${inputClass} pl-9 bg-white font-mono`}
                />
              </div>
              {filtering && (
                <button
                  type='button'
                  onClick={() => {
                    setNameQuery('')
                    setKeyQuery('')
                  }}
                  className='inline-flex items-center justify-center gap-1 px-3 py-2 text-sm font-semibold rounded-lg border border-gray-300 text-gray-700 bg-white hover:bg-gray-50 cursor-pointer'
                >
                  <X className='h-4 w-4' /> Clear
                </button>
              )}
            </div>
          )}
          {filtering && keys.length > 0 && (
            <p className='mb-2 text-xs text-gray-500'>
              Showing {formatNumber(filteredKeys.length)} of {formatNumber(keys.length)} keys
            </p>
          )}

          <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden'>
            {keys.length === 0 ? (
              <p className='p-8 text-center text-sm text-gray-500'>
                No API key yet. Click "New API Key", then sell API calls on it and share the key with your customer.
              </p>
            ) : filteredKeys.length === 0 ? (
              <p className='p-8 text-center text-sm text-gray-500'>No API key matches your search.</p>
            ) : (
              <div className='overflow-x-auto'>
                <table className='w-full'>
                  <thead>
                    <tr className='border-b border-gray-100 bg-gray-50/60'>
                      <th className={`${th} text-left`}>Name</th>
                      <th className={`${th} text-left`}>Key</th>
                      <th className={`${th} text-right`}>Used / Limit</th>
                      <th className={`${th} text-right`}>Left</th>
                      <th className={`${th} text-right`}>Today</th>
                      <th className={`${th} text-right`}>Sold</th>
                      <th className={`${th} text-left`}>Last Call</th>
                      <th className={`${th} text-right`}></th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-gray-100'>
                    {filteredKeys.map((k) => (
                      <tr key={k._id} className='hover:bg-gray-50/80 transition-colors'>
                        <td className={td}>
                          <Link to={`/api-keys/${k._id}`} className='font-semibold text-gray-900 hover:text-indigo-600'>
                            {k.name}
                          </Link>
                          {k.product === 'chassis' && (
                            <>
                              <span className='ml-1.5 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border bg-violet-50 text-violet-700 border-violet-200'>
                                Chassis to RC
                              </span>
                              <span
                                title={k.chassisProvider ? undefined : 'Server default'}
                                className={`ml-1 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${chassisProviderOption(k.chassisProvider, chassisDefault).tag}`}
                              >
                                {chassisProviderOption(k.chassisProvider, chassisDefault).short}
                              </span>
                            </>
                          )}
                          {/* Every Vehicle RC key shows its data source, API 7 included (a key saved without one uses API 7) */}
                          {k.product !== 'chassis' && (
                            <span className={`ml-1.5 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${providerOption(k.provider).tag}`}>
                              {providerOption(k.provider).short}
                            </span>
                          )}
                          {k.consoleUserId && (
                            <Link
                              to={`/console-users/${k.consoleUserId._id}`}
                              title='API console key: paid from the console balance, not the call limit'
                              className='ml-1 inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border bg-amber-50 text-amber-700 border-amber-200'
                            >
                              Console
                            </Link>
                          )}
                          <div className='text-gray-400'>
                            {k.userId ? `${k.userId.name} · ${k.userId.mobile1}` : 'No user linked'}{' '}
                            <span className={`font-semibold ${k.active ? 'text-emerald-600' : 'text-red-500'}`}>({k.active ? 'Active' : 'Inactive'})</span>
                          </div>
                          {(k.contactMobile || k.contactEmail) && (
                            <div className='text-gray-500'>{[k.contactMobile, k.contactEmail].filter(Boolean).join(' · ')}</div>
                          )}
                          {k.website && <div className='text-gray-400 truncate max-w-[220px]'>{k.website}</div>}
                        </td>
                        <td className={`${td} whitespace-nowrap`}>
                          <code className='text-gray-600'>{maskKey(k.key)}</code>
                          <button onClick={() => copyKey(k)} className='ml-2 text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer'>
                            {copiedId === k._id ? 'Copied' : 'Copy'}
                          </button>
                        </td>
                        <td className={`${td} text-right tabular-nums text-gray-700 whitespace-nowrap`}>
                          {formatNumber(k.callCount)} / {formatNumber(k.callLimit)}
                        </td>
                        <td className={`${td} text-right tabular-nums ${k.remaining <= 0 ? 'font-bold text-rose-600' : 'text-gray-700'}`}>
                          {formatNumber(k.remaining)}
                        </td>
                        <td className={`${td} text-right tabular-nums ${k.callsToday ? 'font-bold text-gray-900' : 'text-gray-400'}`}>
                          {formatNumber(k.callsToday)}
                        </td>
                        <td className={`${td} text-right tabular-nums text-gray-700 whitespace-nowrap`}>
                          {formatRupees(k.soldAmount)}
                          {k.pendingAmount > 0 && <div className='text-[11px] font-semibold text-amber-600'>{formatRupees(k.pendingAmount)} pending</div>}
                        </td>
                        <td className={`${td} text-gray-500 whitespace-nowrap`}>{formatDateTime(k.lastUsedAt)}</td>
                        <td className={`${td} text-right whitespace-nowrap`}>
                          <div className='flex items-center justify-end gap-1.5'>
                            <button
                              onClick={() => setSellKey(k)}
                              className='px-2.5 py-1 rounded-lg border border-gray-300 font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer'
                            >
                              Sell Calls
                            </button>
                            <Link
                              to={`/api-keys/${k._id}`}
                              className='px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700'
                            >
                              Details
                            </Link>
                            <RowMenu items={rowActions(k)} label={`Actions for ${k.name}`} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {sellKey && (
        <ApiKeySaleModal
          apiKey={sellKey}
          onClose={() => setSellKey(null)}
          onSaved={(message) => {
            setSellKey(null)
            setSuccess(message)
            loadKeys()
          }}
        />
      )}

      {editing && (
        <div className='fixed inset-0 bg-black/50 z-50 overflow-y-auto'>
          <div className='flex items-start justify-center min-h-full px-3 py-8 sm:py-16'>
            <form onSubmit={saveEdit} className='bg-white rounded-lg shadow-xl max-w-md w-full p-5 space-y-3'>
              <h2 className='text-lg font-bold text-gray-800'>Edit API Key</h2>
              <div>
                <label className={labelClass}>Name</label>
                <input value={editing.name} onChange={(e) => setEditing((f) => ({ ...f, name: e.target.value }))} className={inputClass} autoFocus />
              </div>
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                <div>
                  <label className={labelClass}>
                    Mobile <span className='text-rose-500'>*</span>
                  </label>
                  <input
                    type='tel'
                    inputMode='numeric'
                    required
                    value={editing.contactMobile}
                    onChange={(e) => setEditing((f) => ({ ...f, contactMobile: e.target.value }))}
                    placeholder='10-digit mobile'
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Email <span className='text-gray-400'>(Opt)</span>
                  </label>
                  <input
                    type='email'
                    value={editing.contactEmail}
                    onChange={(e) => setEditing((f) => ({ ...f, contactEmail: e.target.value }))}
                    placeholder='name@company.com'
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Linked User</label>
                <select value={editing.userId} onChange={(e) => setEditing((f) => ({ ...f, userId: e.target.value }))} className={`${inputClass} cursor-pointer`}>
                  <option value=''>No user</option>
                  {users.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name} · {u.mobile1}
                    </option>
                  ))}
                </select>
              </div>
              {editing.product === 'chassis' ? (
                <ChassisSourceSelect
                  value={editing.chassisProvider}
                  onChange={(v) => setEditing((f) => ({ ...f, chassisProvider: v }))}
                  serverDefault={chassisDefault}
                />
              ) : (
              <div>
                <label className={labelClass}>Vehicle data source</label>
                <select
                  value={editing.provider}
                  onChange={(e) => setEditing((f) => ({ ...f, provider: e.target.value }))}
                  className={`${inputClass} cursor-pointer`}
                >
                  {SHARED_PROVIDER_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <p className='text-[11px] text-gray-400 mt-1'>Which API this key's calls go to. The customer always gets the same response format.</p>
              </div>
              )}
              <div>
                <label className={labelClass}>
                  Website <span className='text-gray-400'>(Opt)</span>
                </label>
                <input
                  value={editing.website}
                  onChange={(e) => setEditing((f) => ({ ...f, website: e.target.value }))}
                  placeholder='e.g. sharmainsurance.com'
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Note</label>
                <input value={editing.note} onChange={(e) => setEditing((f) => ({ ...f, note: e.target.value }))} className={inputClass} />
              </div>
              {editError && <div className='p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700'>{editError}</div>}
              <div className='flex gap-2 pt-1'>
                <button
                  type='button'
                  onClick={() => setEditing(null)}
                  className='flex-1 px-4 py-2 text-sm font-semibold rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 cursor-pointer'
                >
                  Cancel
                </button>
                <button
                  type='submit'
                  disabled={saving}
                  className='flex-1 px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteKey && (
        <ApiKeyDeleteModal
          apiKey={deleteKey}
          onClose={() => setDeleteKey(null)}
          onDeleted={(message) => {
            setDeleteKey(null)
            setSuccess(message)
            loadKeys()
          }}
        />
      )}

      {showCreate && (
        <div className='fixed inset-0 bg-black/50 z-50 overflow-y-auto'>
          <div className='flex items-start justify-center min-h-full px-3 py-8 sm:py-16'>
            <form onSubmit={handleCreate} className='bg-white rounded-lg shadow-xl max-w-md w-full p-5 space-y-3'>
              <div>
                <h2 className='text-lg font-bold text-gray-800'>New API Key</h2>
                <p className='text-xs text-gray-500 mt-0.5'>The key starts with 0 calls. Sell API calls on it to give it a limit.</p>
              </div>
              <div>
                <label className={labelClass}>API</label>
                <div className='grid grid-cols-2 gap-2'>
                  {KEY_PRODUCTS.map((p) => (
                    <button
                      key={p.value}
                      type='button'
                      onClick={() => setCreateForm((f) => ({ ...f, product: p.value }))}
                      className={`p-2 rounded-lg border text-left cursor-pointer ${
                        createForm.product === p.value
                          ? p.value === 'chassis' ? 'border-violet-500 bg-violet-50 ring-1 ring-violet-500' : 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500'
                          : 'border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <span className='block text-sm font-semibold text-gray-800'>{p.label}</span>
                      <span className='block text-[11px] text-gray-500 mt-0.5'>{p.note}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClass}>Name</label>
                <input
                  value={createForm.name}
                  onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder='e.g. Sharma Insurance Software'
                  autoFocus
                  className={inputClass}
                />
              </div>
              <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                <div>
                  <label className={labelClass}>
                    Mobile <span className='text-rose-500'>*</span>
                  </label>
                  <input
                    type='tel'
                    inputMode='numeric'
                    required
                    value={createForm.contactMobile}
                    onChange={(e) => setCreateForm((f) => ({ ...f, contactMobile: e.target.value }))}
                    placeholder='10-digit mobile'
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Email <span className='text-gray-400'>(Opt)</span>
                  </label>
                  <input
                    type='email'
                    value={createForm.contactEmail}
                    onChange={(e) => setCreateForm((f) => ({ ...f, contactEmail: e.target.value }))}
                    placeholder='name@company.com'
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>
                  Link to User <span className='text-gray-400'>(Opt)</span>
                </label>
                <select
                  value={createForm.userId}
                  onChange={(e) => setCreateForm((f) => ({ ...f, userId: e.target.value }))}
                  className={`${inputClass} cursor-pointer`}
                >
                  <option value=''>No user</option>
                  {users.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name} · {u.mobile1}
                    </option>
                  ))}
                </select>
              </div>
              {createForm.product === 'chassis' && (
                <ChassisSourceSelect
                  value={createForm.chassisProvider}
                  onChange={(v) => setCreateForm((f) => ({ ...f, chassisProvider: v }))}
                  serverDefault={chassisDefault}
                />
              )}
              {createForm.product !== 'chassis' && (
              <div>
                <label className={labelClass}>Vehicle data source</label>
                <select
                  value={createForm.provider}
                  onChange={(e) => setCreateForm((f) => ({ ...f, provider: e.target.value }))}
                  className={`${inputClass} cursor-pointer`}
                >
                  {SHARED_PROVIDER_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <p className='text-[11px] text-gray-400 mt-1'>Which API this key's calls go to. The customer always gets the same response format.</p>
              </div>
              )}
              <div>
                <label className={labelClass}>
                  Website <span className='text-gray-400'>(Opt)</span>
                </label>
                <input
                  value={createForm.website}
                  onChange={(e) => setCreateForm((f) => ({ ...f, website: e.target.value }))}
                  placeholder='e.g. sharmainsurance.com'
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>
                  Note <span className='text-gray-400'>(Opt)</span>
                </label>
                <input
                  value={createForm.note}
                  onChange={(e) => setCreateForm((f) => ({ ...f, note: e.target.value }))}
                  className={inputClass}
                />
              </div>
              {createError && <div className='p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700'>{createError}</div>}
              <div className='flex gap-2 pt-1'>
                <button
                  type='button'
                  onClick={() => setShowCreate(false)}
                  className='flex-1 px-4 py-2 text-sm font-semibold rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 cursor-pointer'
                >
                  Cancel
                </button>
                <button
                  type='submit'
                  disabled={creating}
                  className='flex-1 px-4 py-2 text-sm font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'
                >
                  {creating ? 'Creating...' : 'Create Key'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default ApiKeys
