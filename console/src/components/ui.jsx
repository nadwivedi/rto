export const card = 'bg-white rounded-xl border border-gray-200 shadow-sm'

export const PageTitle = ({ title, sub, children }) => (
  <div className='flex flex-wrap items-start justify-between gap-2 mb-4'>
    <div>
      <h1 className='text-xl sm:text-2xl font-bold text-gray-900'>{title}</h1>
      {sub && <p className='text-sm text-gray-500 mt-0.5'>{sub}</p>}
    </div>
    {children}
  </div>
)

export const Stat = ({ label, value, sub, tone = 'text-gray-900' }) => (
  <div className={`${card} p-3 sm:p-4`}>
    <p className='text-[11px] font-semibold text-gray-500 uppercase tracking-wide'>{label}</p>
    <p className={`text-xl sm:text-2xl font-bold mt-0.5 ${tone}`}>{value}</p>
    {sub && <p className='text-[11px] text-gray-400 mt-0.5'>{sub}</p>}
  </div>
)

export const Badge = ({ live, children }) => (
  <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${live ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
    {children || (live ? 'Live' : 'Sandbox')}
  </span>
)
