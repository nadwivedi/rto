import { createContext, useContext } from 'react'

// Lets a page's own menu button collapse or expand the desktop sidebar (state lives in the App layout)
export const SidebarContext = createContext({ collapsed: false, toggleSidebar: () => {} })
export const useSidebar = () => useContext(SidebarContext)
