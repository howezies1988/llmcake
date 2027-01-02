import { installFullscreenMenus } from '../../shared/fullscreenMenu.js'
import { createApp } from 'vue'
import App from './App.vue'
import './styles.css'
import './responsive.css'
import '../../shared/quietTheme.css'
import '../../shared/purchaseReveal.css'

createApp(App).mount('#app')

if (
  typeof globalThis.navigator !== 'undefined' &&
  'serviceWorker' in globalThis.navigator &&
  globalThis.location &&
  (globalThis.location.protocol === 'https:' || globalThis.location.hostname === 'localhost' || globalThis.location.hostname === '127.0.0.1')
) {
  globalThis.window.addEventListener('load', () => {
    const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : './'
    const swUrl = (base.endsWith('/') ? base : base + '/') + 'sw.js'
    globalThis.navigator.serviceWorker.register(swUrl).catch(() => {
      // Service worker registration is best-effort.
    })
  })
}

const navBase = import.meta.env && import.meta.env.BASE_URL ? import.meta.env.BASE_URL : '/app/'
let navApp = navBase
if (!navApp.startsWith('/')) {
  const path = globalThis.location.pathname
  navApp = path.includes('/app/') ? path.slice(0, path.indexOf('/app/') + 5) : path.replace(/[^/]*$/, '')
}
if (!navApp.endsWith('/')) navApp += '/'
installFullscreenMenus({ home: navApp.replace(/app\/$/, '') || '/', app: navApp })
