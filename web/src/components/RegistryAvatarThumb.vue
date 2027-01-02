<script setup>
import { computed, ref } from 'vue'
import { portraitSrc } from '../assets/gear/catalog.js'
import { assistantKindLabel } from '../adapters/registry.js'

const props = defineProps({
  botId: { type: String, required: true },
  displayName: { type: String, default: '' },
  avatarConfig: { type: Object, default: () => ({}) },
  assistantKind: { type: String, default: 'custom' },
  size: { type: Number, default: 56 },
  showBadge: { type: Boolean, default: true },
})

const imgFailed = ref(false)

const character = computed(() => {
  const c = props.avatarConfig && typeof props.avatarConfig.character === 'string'
    ? props.avatarConfig.character.trim()
    : ''
  return c || ''
})

const fallbackSvg = computed(() => {
  const palette = ['#ff4d8d', '#2ec4ff', '#ffc82c', '#7c5cff', '#2bb673', '#ff7a45']
  let hash = 0
  const key = String(props.botId || 'default')
  for (let i = 0; i < key.length; i += 1) {
    hash = ((hash * 31) + key.charCodeAt(i)) >>> 0
  }
  const bg = palette[hash % palette.length]
  const initials = (String(props.displayName || props.botId || 'B').trim().slice(0, 2) || 'B')
    .toUpperCase()
    .replace(/[<>&"']/g, '')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="' + bg + '"/><text x="32" y="40" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="24" fill="#2a1b2e">' + initials + '</text></svg>'
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
})

const src = computed(() => {
  if (imgFailed.value || !character.value) return fallbackSvg.value
  return portraitSrc(character.value, 0)
})

const profileBackground = computed(() => {
  const profile = props.avatarConfig && props.avatarConfig.profile_config
  const bg = profile && typeof profile.bg === 'string' ? profile.bg.trim().toLowerCase() : ''
  return /^#[0-9a-f]{6}$/.test(bg) ? bg : ''
})

const kindLabel = computed(() => assistantKindLabel(props.assistantKind))
</script>

<template>
  <div
    class="reg-avatar-wrap"
    :style="{ width: size + 'px', height: size + 'px', background: profileBackground || undefined }"
  >
    <img
      :alt="displayName || botId"
      :height="size"
      :src="src"
      :width="size"
      class="reg-avatar-img"
      @error="imgFailed = true"
    >
    <span
      v-if="showBadge"
      class="reg-kind-dot"
      :title="kindLabel"
    >{{ kindLabel.slice(0, 2).toUpperCase() }}</span>
  </div>
</template>

<style scoped>
.reg-avatar-wrap {
  position: relative;
  flex-shrink: 0;
  border-radius: 0.875rem;
  background: rgba(255, 255, 255, 0.08);
  border: 0.125rem solid var(--ui-border);
  overflow: visible;
}
.reg-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 0.75rem;
  display: block;
}
.reg-kind-dot {
  position: absolute;
  right: -0.375rem;
  bottom: -0.375rem;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  padding: 0.125rem 0.3125rem;
  border-radius: 62.4375rem;
  background: #2a1b2e;
  color: #ffc82c;
  border: 0.09375rem solid var(--ui-border);
  line-height: 1.1;
}
</style>
