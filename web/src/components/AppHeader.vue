<script setup>
import { computed, inject } from 'vue'
import BrandLogo from './BrandLogo.vue'
import ArcadeNavMenu from './ArcadeNavMenu.vue'
import { BAKERY_TABS, bakeryTabHash } from '../domain/bakeryTabs.js'

const navigation = inject('app-header-navigation', null)
const active = computed(() => navigation?.active.value || '')
const homeHref = computed(() => {
  if (navigation) return navigation.homeHref.value
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/app/'
  return base === './' ? '../' : base.replace(/app\/?$/, '') || '/' 
})

function select(id) {
  if (navigation) {
    navigation.select(id)
    return
  }
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/app/'
  globalThis.location.assign(base + bakeryTabHash(id))
}
</script>

<template>
  <header class="intro app-header">
    <nav
      aria-label="Bakery"
      class="bakery-nav"
    >
      <div class="bakery-nav-top">
        <BrandLogo />
        <ArcadeNavMenu
          :tabs="BAKERY_TABS"
          :active="active"
          :home-href="homeHref"
          @select="select"
          @keydown="(event, id) => navigation && navigation.keydown(event, id)"
        />
      </div>
    </nav>
  </header>
</template>
