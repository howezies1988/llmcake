/* global document */
import { createApp, h, shallowReactive } from 'vue'
import ThemedSelect from './components/ThemedSelect.vue'
import css from './components/themedSelect.css?inline'

export function mountBotDropdown(host, initial) {
  const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' })
  shadow.replaceChildren()
  const style = document.createElement('style')
  style.textContent = css + `
    :host {
      display: block; width: 100%; box-sizing: border-box;
      --fg: #f6ebd4; --muted: #cbbad0; --surface: #161022; --surface-alt: #1d1230;
      --border: #3ce0ff; --shadow: #ff3db5; --primary: #ff4d8d; --pink-text: #ff3db5;
      --accent-gold: #ffd24a; --focus: #ffd24a;
      --font-sans: "Pixelify Sans", sans-serif; --font-display: "Pixelify Sans", sans-serif;
      color: var(--fg);
    }
    *, *::before, *::after { box-sizing: border-box; }
  `
  const mount = document.createElement('div')
  shadow.append(style, mount)
  const state = shallowReactive({ options: initial })
  const app = createApp({
    setup() {
      return () => {
        const o = state.options
        return h(ThemedSelect, {
          modelValue: o.value,
          options: o.options,
          placeholder: o.placeholder || '',
          ariaLabel: "Choose which bot's avatar and wallet to view",
          testId: 'live-bot-switch',
          variant: 'bot',
          portalTarget: mount,
          summaryTestIds: false,
          onChange: (id) => state.options.onChange(String(id)),
        })
      }
    },
  })
  app.mount(mount)
  return {
    update(options) { state.options = options },
    unmount() { app.unmount(); shadow.replaceChildren() },
  }
}
