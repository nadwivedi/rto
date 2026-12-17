// Soft wave backgrounds shared by the redesigned pages. Same shapes everywhere; each page picks a palette.
import { useEffect } from 'react'

const PALETTES = {
  // Order Book: lavender and sky blue
  blue: {
    page: { back: ['#c7d0fb', '#dde3fd', '#eef1fd'], mid: ['#b9c6fa', '#e4e9fd'] },
    nav: { ribbon: ['#9fc0ff', '#c7d9ff', '#eef3ff'], back: ['#c4b8fb', '#dcd5fd', '#f3f1ff'], low: ['#b5cfff', '#f5f8ff'] },
  },
  // Insurance: pale blue, light lavender, cool grey and icy blue
  ice: {
    page: { back: ['#d0dbf2', '#e2e8f6', '#f1f4fa'], mid: ['#c6d4ef', '#e9eef8'] },
    nav: { ribbon: ['#bcd4f2', '#dbe7f7', '#f1f6fc'], back: ['#d6d2f1', '#e6e4f6', '#f5f4fb'], low: ['#c9d3e3', '#f4f6fa'] },
    low: { back: ['#dfe3f6', '#ebeef8', '#f4f6fb'], mid: ['#d3e2f6', '#eef3fa'] },
  },
  // Driving Licence: soft light blues only, blending from sky blue to near white
  sky: {
    page: { back: ['#c9dcfb', '#deeafd', '#f0f6fe'], mid: ['#b8d2f8', '#e5effd'] },
    nav: { ribbon: ['#a9c9f7', '#cfe1fa', '#eef5fe'], back: ['#bcd5f8', '#d9e8fc', '#f2f7fe'], low: ['#b6d0f6', '#f5f9ff'] },
  },
  // Party: light peach and apricot blending into muted coral
  peach: {
    page: { back: ['#fbd3c2', '#fde4d7', '#fff3ec'], mid: ['#f8c4ae', '#feeadf'] },
    nav: { ribbon: ['#f7bea6', '#fcdccc', '#fff4ee'], back: ['#fdd5b8', '#fee6d4', '#fff6ef'], low: ['#f5b9a3', '#fff7f3'] },
  },
  // Party: light grey and silver blending into a soft charcoal grey
  grey: {
    page: { back: ['#d3d6db', '#e4e6e9', '#f3f4f6'], mid: ['#c6cad0', '#e9ebee'] },
    nav: { ribbon: ['#c2c6cc', '#dddfe3', '#f2f3f5'], back: ['#d0d3d8', '#e3e5e8', '#f5f6f7'], low: ['#bfc3c9', '#f6f7f8'] },
  },
  // Party: delicate blush pink and light rose blending into a dusty pink
  blush: {
    page: { back: ['#f6cdd8', '#fbe2e9', '#fff3f6'], mid: ['#f1bfcd', '#fde8ee'] },
    nav: { ribbon: ['#f0bccb', '#f9dbe3', '#fff3f6'], back: ['#f7d0db', '#fbe4ea', '#fff6f8'], low: ['#eeb9c8', '#fff7f9'] },
  },
  // Party: warm ivory (#FFFDF8), champagne beige (#F3EBDD) and a subtle muted sand (#E8DDCC)
  champagne: {
    page: { back: ['#e8ddcc', '#f3ebdd', '#fffdf8'], mid: ['#e4d8c5', '#f6f0e5'] },
    nav: { ribbon: ['#e6dac8', '#f1e8da', '#fffdf8'], back: ['#ebe1d1', '#f5eee3', '#fffdf8'], low: ['#e3d7c4', '#fffdf8'] },
  },
  // Party: warm cream (#F7F8F1), light sage green (#E8EDDF) and muted pastel green (#DCE5D3)
  sage: {
    page: { back: ['#dce5d3', '#e8eddf', '#f7f8f1'], mid: ['#d6e0cc', '#edf1e6'] },
    nav: { ribbon: ['#d8e2cf', '#e6ecdd', '#f7f8f1'], back: ['#dfe7d6', '#ebf0e3', '#f9faf4'], low: ['#d5dfcb', '#f9faf5'] },
  },
  // Party: light powder blue (#F5FAFF), soft silver-grey (#E4EDF5) and muted blue-grey (#D5E1EB)
  powder: {
    page: { back: ['#d5e1eb', '#e4edf5', '#f5faff'], mid: ['#cfdce8', '#e9f1f8'] },
    nav: { ribbon: ['#d1deea', '#e2ebf4', '#f5faff'], back: ['#d9e4ee', '#e7eff7', '#f7fbff'], low: ['#cedbe7', '#f7fbff'] },
  },
  // WhatsApp: light mint green blending into soft teal (no blue)
  mint: {
    page: { back: ['#bfe9da', '#d9f3ea', '#effaf6'], mid: ['#a8e0d2', '#e2f6f0'] },
    nav: { ribbon: ['#9fdccd', '#c9eee3', '#eefaf6'], back: ['#b5ebd3', '#d4f3e5', '#f1fbf7'], low: ['#a3dccf', '#f3fcf9'] },
  },
  // Vehicle Registration: mint, light teal and pale sky blue
  teal: {
    page: { back: ['#bfe8dc', '#d8f1ea', '#eef8f5'], mid: ['#a9dfd6', '#e1f4f0'] },
    nav: { ribbon: ['#a8d6f4', '#cde7f8', '#eef7fd'], back: ['#a3e0c8', '#cbecdf', '#eff9f5'], low: ['#9fd8d0', '#f2fbfa'] },
  },
}

// Large waves in the top right of the page, flowing towards the centre; behind everything
export const PageWaves = ({ palette = 'blue' }) => {
  const c = PALETTES[palette].page
  // Popups opened on this page take its colours (see .popup-surface in index.css)
  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--popup-1', c.back[2])
    root.setProperty('--popup-2', c.back[1])
    return () => {
      root.removeProperty('--popup-1')
      root.removeProperty('--popup-2')
    }
  }, [c])
  const id = (n) => `pw-${palette}-${n}`
  return (
    <div aria-hidden='true' className='pointer-events-none absolute inset-x-0 top-0 -z-10 h-[680px] overflow-hidden'>
      <svg className='absolute right-0 top-0 h-full w-full min-w-[900px]' viewBox='0 0 1200 680' preserveAspectRatio='xMaxYMin slice'>
        <defs>
          <linearGradient id={id('back')} x1='1' y1='0' x2='0.2' y2='0.8'>
            <stop offset='0' stopColor={c.back[0]} stopOpacity='0.75' />
            <stop offset='0.55' stopColor={c.back[1]} stopOpacity='0.45' />
            <stop offset='1' stopColor={c.back[2]} stopOpacity='0' />
          </linearGradient>
          <linearGradient id={id('mid')} x1='1' y1='0' x2='0.3' y2='0.7'>
            <stop offset='0' stopColor={c.mid[0]} stopOpacity='0.55' />
            <stop offset='1' stopColor={c.mid[1]} stopOpacity='0' />
          </linearGradient>
          <linearGradient id={id('sheen')} x1='1' y1='0' x2='0' y2='0.6'>
            <stop offset='0' stopColor='#ffffff' stopOpacity='0.9' />
            <stop offset='1' stopColor='#ffffff' stopOpacity='0' />
          </linearGradient>
          <filter id={id('blur')} x='-10%' y='-10%' width='120%' height='120%'>
            <feGaussianBlur stdDeviation='14' />
          </filter>
        </defs>
        <path d='M1200 0 H360 C 520 120, 690 210, 860 262 C 990 302, 1110 330, 1200 420 Z' fill={`url(#${id('back')})`} />
        <path d='M1200 0 H640 C 740 96, 850 160, 970 196 C 1070 226, 1150 246, 1200 300 Z' fill={`url(#${id('mid')})`} />
        <path d='M520 0 C 660 120, 800 196, 940 236 C 1050 268, 1140 290, 1200 340' fill='none' stroke={`url(#${id('sheen')})`} strokeWidth='46' filter={`url(#${id('blur')})`} />
        <path d='M760 0 C 840 70, 920 116, 1020 146 C 1100 170, 1160 186, 1200 214' fill='none' stroke={`url(#${id('sheen')})`} strokeWidth='26' filter={`url(#${id('blur')})`} opacity='0.8' />
      </svg>
    </div>
  )
}

// Softer waves lower down the page, also flowing from the right towards the centre left (palettes with a 'low' set)
export const PageWavesLower = ({ palette = 'ice' }) => {
  const c = PALETTES[palette].low
  if (!c) return null
  const id = (n) => `pwl-${palette}-${n}`
  return (
    <div aria-hidden='true' className='pointer-events-none absolute inset-x-0 bottom-0 top-[560px] -z-10 overflow-hidden'>
      <svg className='absolute inset-0 h-full w-full' viewBox='0 0 1200 1000' preserveAspectRatio='none'>
        <defs>
          <linearGradient id={id('back')} x1='1' y1='0' x2='0' y2='1'>
            <stop offset='0' stopColor={c.back[0]} stopOpacity='0.7' />
            <stop offset='0.6' stopColor={c.back[1]} stopOpacity='0.4' />
            <stop offset='1' stopColor={c.back[2]} stopOpacity='0' />
          </linearGradient>
          <linearGradient id={id('mid')} x1='1' y1='0.2' x2='0' y2='0.9'>
            <stop offset='0' stopColor={c.mid[0]} stopOpacity='0.6' />
            <stop offset='1' stopColor={c.mid[1]} stopOpacity='0' />
          </linearGradient>
          <linearGradient id={id('sheen')} x1='1' y1='0' x2='0' y2='1'>
            <stop offset='0' stopColor='#ffffff' stopOpacity='0.85' />
            <stop offset='1' stopColor='#ffffff' stopOpacity='0' />
          </linearGradient>
          <filter id={id('blur')} x='-10%' y='-10%' width='120%' height='120%'>
            <feGaussianBlur stdDeviation='16' />
          </filter>
        </defs>
        <path d='M1200 80 C 1040 220, 860 300, 640 400 C 440 490, 220 600, 0 760 L 0 1000 L 1200 1000 Z' fill={`url(#${id('back')})`} />
        <path d='M1200 360 C 1060 460, 900 520, 700 600 C 520 672, 300 780, 120 1000 L 1200 1000 Z' fill={`url(#${id('mid')})`} />
        <path d='M1200 60 C 1030 210, 850 290, 630 390 C 430 480, 210 590, 0 750' fill='none' stroke={`url(#${id('sheen')})`} strokeWidth='40' filter={`url(#${id('blur')})`} />
        <path d='M1200 340 C 1060 440, 900 500, 700 580 C 520 652, 300 760, 120 980' fill='none' stroke={`url(#${id('sheen')})`} strokeWidth='24' filter={`url(#${id('blur')})`} opacity='0.8' />
      </svg>
    </div>
  )
}

// Ribbons behind the top navbar, running from the top right towards the centre left
export const NavbarWaves = ({ palette = 'blue' }) => {
  const c = PALETTES[palette].nav
  const id = (n) => `nw-${palette}-${n}`
  return (
    <svg className='absolute inset-0 h-full w-full' viewBox='0 0 1400 100' preserveAspectRatio='none'>
      <defs>
        <linearGradient id={id('ribbon')} x1='1' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor={c.ribbon[0]} stopOpacity='0.85' />
          <stop offset='0.6' stopColor={c.ribbon[1]} stopOpacity='0.5' />
          <stop offset='1' stopColor={c.ribbon[2]} stopOpacity='0' />
        </linearGradient>
        <linearGradient id={id('back')} x1='1' y1='0' x2='0.1' y2='1'>
          <stop offset='0' stopColor={c.back[0]} stopOpacity='0.8' />
          <stop offset='0.65' stopColor={c.back[1]} stopOpacity='0.45' />
          <stop offset='1' stopColor={c.back[2]} stopOpacity='0' />
        </linearGradient>
        <linearGradient id={id('low')} x1='1' y1='0' x2='0' y2='0.8'>
          <stop offset='0' stopColor={c.low[0]} stopOpacity='0.7' />
          <stop offset='1' stopColor={c.low[1]} stopOpacity='0' />
        </linearGradient>
        <linearGradient id={id('shine')} x1='1' y1='0' x2='0' y2='0'>
          <stop offset='0' stopColor='#ffffff' stopOpacity='0.95' />
          <stop offset='1' stopColor='#ffffff' stopOpacity='0' />
        </linearGradient>
        <filter id={id('soft')} x='-5%' y='-50%' width='110%' height='200%'>
          <feGaussianBlur stdDeviation='4' />
        </filter>
      </defs>
      {/* back: widest, from the top right */}
      <path d='M1400 0 H520 C 700 30, 860 18, 1010 52 C 1140 82, 1260 96, 1400 74 Z' fill={`url(#${id('back')})`} filter={`url(#${id('soft')})`} />
      {/* middle ribbon */}
      <path d='M1400 0 H780 C 900 26, 1020 12, 1130 40 C 1230 64, 1320 70, 1400 52 Z' fill={`url(#${id('ribbon')})`} filter={`url(#${id('soft')})`} />
      {/* low wave reaching towards the centre left */}
      <path d='M1400 100 V58 C 1280 84, 1160 60, 1020 74 C 860 90, 700 70, 520 92 C 440 100, 380 100, 340 100 Z' fill={`url(#${id('low')})`} filter={`url(#${id('soft')})`} />
      {/* glassy highlights along the crests */}
      <path d='M560 6 C 720 34, 870 22, 1020 54 C 1150 82, 1270 92, 1400 72' fill='none' stroke={`url(#${id('shine')})`} strokeWidth='10' filter={`url(#${id('soft')})`} opacity='0.85' />
      <path d='M820 4 C 930 28, 1040 16, 1140 42 C 1240 66, 1330 70, 1400 54' fill='none' stroke={`url(#${id('shine')})`} strokeWidth='1.5' opacity='0.9' />
    </svg>
  )
}

// The full-width navbar band (frosted white + waves); its height matches each page's top bar inside <main>
// Bottom tint and soft edge shadow of the band, per palette (written out in full so Tailwind finds the classes)
const BAND = {
  blue: 'to-[#f3f6ff]/55 shadow-[0_18px_40px_-30px_rgba(30,64,175,0.35)]',
  teal: 'to-[#effaf6]/55 shadow-[0_18px_40px_-30px_rgba(15,118,110,0.35)]',
  ice: 'to-[#f1f4fb]/55 shadow-[0_18px_40px_-30px_rgba(71,85,140,0.32)]',
  sky: 'to-[#f1f6fe]/55 shadow-[0_18px_40px_-30px_rgba(37,99,235,0.3)]',
  mint: 'to-[#effaf6]/55 shadow-[0_18px_40px_-30px_rgba(13,148,136,0.3)]',
  grey: 'to-[#f3f4f6]/55 shadow-[0_18px_40px_-30px_rgba(55,65,81,0.3)]',
  blush: 'to-[#fff3f6]/55 shadow-[0_18px_40px_-30px_rgba(192,108,132,0.32)]',
  champagne: 'to-[#fffdf8]/55 shadow-[0_18px_40px_-30px_rgba(154,134,112,0.3)]',
  sage: 'to-[#f7f8f1]/55 shadow-[0_18px_40px_-30px_rgba(110,135,104,0.3)]',
  powder: 'to-[#f5faff]/55 shadow-[0_18px_40px_-30px_rgba(100,128,153,0.3)]',
  peach: 'to-[#fff4ee]/55 shadow-[0_18px_40px_-30px_rgba(224,122,95,0.32)]',
}

// compact: 68px, for pages using <PageTopBar>; otherwise 78 / 86 / 94px for the Order Book's taller bar
export const NavbarBand = ({ palette = 'blue', compact = false }) => (
  <div aria-hidden='true' className={`pointer-events-none absolute inset-x-0 top-0 z-[1] overflow-hidden bg-gradient-to-b from-white/80 via-white/65 backdrop-blur-md ${compact ? 'h-[68px]' : 'h-[78px] sm:h-[86px] md:h-[94px]'} ${BAND[palette]}`}>
    <NavbarWaves palette={palette} />
  </div>
)
