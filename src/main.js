import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

const storedTheme = localStorage.getItem('draftcompare-theme')
const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
document.documentElement.dataset.theme = storedTheme || (prefersDark ? 'draftdark' : 'draft')

createApp(App).mount('#app')
