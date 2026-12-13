import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  // GitHub project pages are served from /<repo>/, so relative assets are required.
  base: mode === 'gh-pages' ? './' : '/',
  plugins: [vue(), tailwindcss()],
}))
