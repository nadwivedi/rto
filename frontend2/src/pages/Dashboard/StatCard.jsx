import { ArrowRight } from 'lucide-react'

// One total (Dashboard, Order Book): glossy round icon, big number and label on a soft tinted card with layered waves along the bottom.

const ACCENTS = {
  blue: {
    card: 'from-[#eef4ff] via-[#e4eeff] to-[#d3e3ff] border-[#d5e3fb]',
    icon: 'from-[#5b9bff] via-[#2f6fef] to-[#1b4fd1] shadow-[0_8px_18px_-6px_rgba(37,99,235,0.6)]',
    wave: ['#bcd4ff', '#93b8fb', '#6f9cf2'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(37,99,235,0.45)]',
  },
  emerald: {
    card: 'from-[#ecfaf3] via-[#e0f6ea] to-[#c9eedb] border-[#cdebdb]',
    icon: 'from-[#4cd894] via-[#1fae68] to-[#0f8a4f] shadow-[0_8px_18px_-6px_rgba(16,145,85,0.6)]',
    wave: ['#bfeacf', '#93dab1', '#6cc893'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(16,145,85,0.45)]',
  },
  amber: {
    card: 'from-[#fff5ea] via-[#ffecd9] to-[#ffdcbd] border-[#fbe0c6]',
    icon: 'from-[#ffb45c] via-[#fb8a24] to-[#ea6c0c] shadow-[0_8px_18px_-6px_rgba(234,108,12,0.6)]',
    wave: ['#ffd9b3', '#ffc08a', '#fba463'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(234,108,12,0.45)]',
  },
  rose: {
    card: 'from-[#fff0f2] via-[#ffe5e9] to-[#ffd3db] border-[#fbd6dd]',
    icon: 'from-[#ff7186] via-[#e8435c] to-[#c41f3b] shadow-[0_8px_18px_-6px_rgba(200,31,59,0.6)]',
    wave: ['#ffcdd6', '#fba9b8', '#f2879b'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(200,31,59,0.45)]',
  },
  // Order Book's own colours, so its cards don't look like the Dashboard's
  indigo: {
    card: 'from-[#eef0ff] via-[#e3e6ff] to-[#cfd4ff] border-[#d6daf8]',
    icon: 'from-[#8b93ff] via-[#5b63f0] to-[#3b3fc9] shadow-[0_8px_18px_-6px_rgba(67,56,202,0.6)]',
    wave: ['#c9cdff', '#a5abf7', '#8288ec'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(67,56,202,0.45)]',
  },
  gold: {
    card: 'from-[#fffbe8] via-[#fff4cc] to-[#ffe89e] border-[#f8e6a6]',
    icon: 'from-[#ffd84d] via-[#f2b705] to-[#c98f00] shadow-[0_8px_18px_-6px_rgba(201,143,0,0.6)]',
    wave: ['#ffe9a3', '#fcd86b', '#f2c53c'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(201,143,0,0.45)]',
  },
  teal: {
    card: 'from-[#eafbf9] via-[#d9f6f2] to-[#bdeee7] border-[#c7ebe5]',
    icon: 'from-[#4fd8c8] via-[#14b3a1] to-[#0b8a7c] shadow-[0_8px_18px_-6px_rgba(13,148,136,0.6)]',
    wave: ['#b5ece4', '#86dcd0', '#5cc9ba'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(13,148,136,0.45)]',
  },
  fuchsia: {
    card: 'from-[#fdf0ff] via-[#fae3fe] to-[#f4cdfb] border-[#f1d5f8]',
    icon: 'from-[#f07cff] via-[#d63ce8] to-[#a21cbd] shadow-[0_8px_18px_-6px_rgba(162,28,189,0.6)]',
    wave: ['#f3c8fa', '#e7a2f3', '#d97de9'],
    hover: 'hover:shadow-[0_16px_32px_-14px_rgba(162,28,189,0.45)]',
  },
}

// Layered translucent waves across the bottom of the card, deepest at the lower right
const CardWaves = ({ colors }) => (
  <svg aria-hidden='true' className='pointer-events-none absolute inset-x-0 bottom-0 h-[46%] w-full origin-bottom transition-transform duration-500 ease-out group-hover:scale-y-110' viewBox='0 0 300 60' preserveAspectRatio='none'>
    <path d='M0 34 C 40 22, 78 22, 118 32 C 160 42, 196 44, 236 30 C 260 22, 282 16, 300 14 L 300 60 L 0 60 Z' fill={colors[0]} fillOpacity='0.45' />
    <path d='M0 44 C 46 34, 92 36, 134 44 C 176 52, 214 50, 252 38 C 272 32, 288 30, 300 30 L 300 60 L 0 60 Z' fill={colors[1]} fillOpacity='0.45' />
    <path d='M0 54 C 54 46, 104 48, 150 54 C 196 59, 238 56, 300 44 L 300 60 L 0 60 Z' fill={colors[2]} fillOpacity='0.4' />
    <path d='M0 34 C 40 22, 78 22, 118 32 C 160 42, 196 44, 236 30 C 260 22, 282 16, 300 14' fill='none' stroke='#ffffff' strokeOpacity='0.75' strokeWidth='1.25' vectorEffect='non-scaling-stroke' />
  </svg>
)

// With onClick it becomes a filter button: active draws a ring round it
const StatCard = ({ label, value, icon, accent = 'blue', onClick, active = false }) => {
  const Icon = icon
  const a = ACCENTS[accent] || ACCENTS.blue
  const Box = onClick ? 'button' : 'div'
  return (
    <Box
      {...(onClick ? { type: 'button', onClick, 'aria-pressed': active } : {})}
      className={`group relative block w-full overflow-hidden rounded-2xl border bg-gradient-to-br text-left ${a.card} shadow-[0_1px_2px_rgba(15,23,42,0.05),0_8px_20px_-12px_rgba(15,23,42,0.18)] transition duration-300 ease-out hover:-translate-y-0.5 ${a.hover} ${onClick ? 'cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25' : ''} ${active ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas' : ''}`}
    >
      {/* soft light at the top left for depth */}
      <span aria-hidden='true' className='pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full bg-white/60 blur-2xl' />
      <CardWaves colors={a.wave} />

      <div className='relative flex min-h-[88px] items-center gap-3 px-3.5 pb-4 pt-3 md:min-h-[96px] md:px-4 2xl:gap-4 2xl:px-5'>
        {/* glossy round icon */}
        <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br text-white ring-2 ring-white/70 md:h-12 md:w-12 2xl:h-[52px] 2xl:w-[52px] ${a.icon}`}>
          <span aria-hidden='true' className='absolute inset-x-1.5 top-0.5 h-1/2 rounded-full bg-gradient-to-b from-white/55 to-white/0' />
          <Icon className='relative h-5 w-5 drop-shadow-sm md:h-6 md:w-6' strokeWidth={2.2} />
        </span>

        <div className='min-w-0 flex-1'>
          <p className='text-[26px] font-extrabold leading-none tracking-tight text-ink tabular-nums md:text-[32px]'>{value}</p>
          <p className='mt-1 text-xs font-semibold leading-snug text-slate-700 md:text-[13px] 2xl:text-sm'>{label}</p>
        </div>

        {/* small white arrow */}
        <span aria-hidden='true' className='hidden h-7 w-7 shrink-0 2xl:h-8 2xl:w-8 items-center justify-center rounded-full bg-white text-slate-600 shadow-[0_2px_8px_-2px_rgba(15,23,42,0.2)] ring-1 ring-black/5 transition duration-300 group-hover:translate-x-0.5 group-hover:text-ink min-[420px]:flex lg:max-[1399px]:hidden'>
          <ArrowRight className='h-3.5 w-3.5 2xl:h-4 2xl:w-4' strokeWidth={2.2} />
        </span>
      </div>
    </Box>
  )
}

export default StatCard
