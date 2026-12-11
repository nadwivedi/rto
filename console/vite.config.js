import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The RTO Sarthi API console (apiconsole.rtosarthi.com). Port 5178 is allowed by the backend's CORS list.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5178 }
})
