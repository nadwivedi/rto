// Shared by the page headers (the bell, the account menu and the dashboard's date pill)

export const initialsOf = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'U'

export const headerPill = 'flex h-10 items-center sm:h-11 rounded-full border border-white/80 bg-white/75 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-4px_rgba(30,64,175,0.12)] backdrop-blur transition duration-200'
