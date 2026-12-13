import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  base: '/meow-cube-timer/',
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  build: {
    modulePreload: false,
    rollupOptions: {
      input: 'index.html',
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return;
          if (/cubing[\\/]dist[\\/]lib[\\/]cubing[\\/]chunks[\\/](search-worker-entry\.js|inside-|puzzles-dynamic-|search-dynamic-|twips|big-puzzle-|twisty-dynamic-)/.test(id)) return;
          return 'cubing';
        },
      },
    },
  },
})