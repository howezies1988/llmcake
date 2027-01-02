import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'

export default [
  { ignores: ['dist/**', 'dist-app/**', 'dist-home-live-e2e/**', 'dist-seo-e2e/**', 'dist-cake-api-e2e/**', 'dist-purchase-reveal-e2e/**', 'dist-cake-api-e2e.lock/**', 'dist-attrib-static/**', 'dist-claim-mode-static/**', 'public/wasm/**', 'node_modules/**', 'playwright-report/**', 'test-results/**'] },
  {
    files: ['vite.config.js', 'playwright.config.js'],
    languageOptions: { globals: { process: 'readonly' } },
  },
  {
    files: ['src/**/*.test.js'],
    languageOptions: { globals: { Buffer: 'readonly', URL: 'readonly' } },
  },
  {
    files: ['e2e/**/*.js'],
    languageOptions: { globals: { Buffer: 'readonly', URL: 'readonly', localStorage: 'readonly', process: 'readonly' } },
  },
  js.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },
]
