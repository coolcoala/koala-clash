import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// main and preload leave dependencies external by default
export default defineConfig(({ mode }) => ({
  main: {},
  preload: {},
  renderer: {
    build: {
      rolldownOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          traymenu: resolve('src/renderer/traymenu.html')
        }
      }
    },
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        ...(mode === 'profiling' ? { 'react-dom/client': 'react-dom/profiling' } : {})
      }
    },
    plugins: [react(), tailwindcss()]
  }
}))
