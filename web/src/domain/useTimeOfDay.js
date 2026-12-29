import { onMounted, onUnmounted, ref } from 'vue'
import { readTodQuery, resolveTod } from './timeOfDay.js'

export function useTimeOfDay() {
  const override = ref('')
  const band = ref('day')
  const instant = ref(false)
  let timer = null
  let instantTimer = null

  function sync() {
    band.value = resolveTod(override.value)
  }

  function pick(next) {
    override.value = next || ''
    instant.value = true
    sync()
    if (instantTimer !== null) globalThis.clearTimeout(instantTimer)
    instantTimer = globalThis.setTimeout(() => {
      instant.value = false
      instantTimer = null
    }, 40)
  }

  onMounted(() => {
    override.value = readTodQuery(globalThis.location.search)
    sync()
    timer = globalThis.setInterval(sync, 30000)
  })

  onUnmounted(() => {
    if (timer !== null) globalThis.clearInterval(timer)
    if (instantTimer !== null) globalThis.clearTimeout(instantTimer)
  })

  return { band, override, instant, pick }
}
