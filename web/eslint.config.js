import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'

export default [
  { ignores: ['dist/**', 'dist-app/**', 'node_modules/**', 'playwright-report/**', 'test-results/**'] },
  {
    files: ['vite.config.js'],
    languageOptions: { globals: { process: 'readonly' } },
  },
  {
    files: ['src/**/*.test.js'],
    languageOptions: { globals: { Buffer: 'readonly' } },
  },
  js.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },
]
