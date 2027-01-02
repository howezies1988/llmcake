<script setup>
import { onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'

const props = defineProps({
  botId: { type: String, default: '' },
  refreshKey: { type: [Number, String], default: 0 },
  botOptions: { type: Array, default: null },
})
const emit = defineEmits(['select', 'changed'])
const host = ref(null)
const failed = ref(false)
let handle = null
let alive = true

function siteBase() {
  const base = import.meta.env.BASE_URL || '/app/'
  const current = new globalThis.URL(globalThis.window.location.href)
  const absolute = new globalThis.URL(base, current)
  if (base !== './' && /app\/?$/.test(absolute.pathname)) {
    absolute.pathname = absolute.pathname.replace(/app\/?$/, '')
  } else {
    const index = current.pathname.lastIndexOf('/app/')
    absolute.pathname = index >= 0 ? current.pathname.slice(0, index + 1) : '/'
  }
  absolute.search = ''
  absolute.hash = ''
  return absolute
}

function options() {
  return {
    botId: props.botId,
    refreshKey: props.refreshKey,
    botOptions: props.botOptions ? JSON.parse(JSON.stringify(toRaw(props.botOptions))) : undefined,
    onSelectBot: (id) => emit('select', id),
    onChanged: () => emit('changed'),
  }
}

onMounted(async () => {
  try {
    const base = siteBase()
    const response = await globalThis.fetch(new globalThis.URL('live-avatar-manifest.json', base), { cache: 'no-cache' })
    if (!response.ok) throw new Error('Live avatar unavailable')
    const manifest = await response.json()
    const url = new globalThis.URL(manifest.file, base).href
    const module = await import(/* @vite-ignore */ url)
    if (!alive || !host.value) return
    handle = module.mountLiveAvatar(host.value, options())
  } catch {
    if (alive) failed.value = true
  }
})

watch(() => [props.botId, props.refreshKey, props.botOptions], () => {
  if (handle) handle.update(options())
})

onBeforeUnmount(() => {
  alive = false
  if (handle) handle.unmount()
  handle = null
})
</script>

<template>
  <div
    ref="host"
    class="live-avatar-host"
    data-testid="app-live-avatar"
  >
    <p v-if="failed">
      Live avatar unavailable. Reload the page to try again.
    </p>
  </div>
</template>

<style scoped>
.live-avatar-host {
  display: block;
  width: 100%;
  min-width: 0;
}
</style>
