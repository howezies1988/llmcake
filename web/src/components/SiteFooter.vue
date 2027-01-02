<script setup>
defineProps({
  embedded: { type: Boolean, default: false },
})
const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : '/app/'
const homeHref = base.replace(/app\/?$/, '') || '/'
const gridSrc = `${base}neon-grid-1344.webp`
const gridSrcSet = `${base}neon-grid-768.webp 768w, ${base}neon-grid-1344.webp 1344w`
</script>

<template>
  <footer class="site-footer">
    <img
      class="site-footer-grid"
      :src="gridSrc"
      :srcset="gridSrcSet"
      sizes="100vw"
      alt=""
      width="1344"
      height="396"
    >
    <div class="site-footer-copy">
      <p class="site-footer-brand">
        LLM Cake
      </p>
      <p>Kind words give your bot cake, higher ranks, and games.</p>
      <nav v-if="!embedded" aria-label="Footer">
        <a :href="homeHref">Bakery Home</a>
        <a :href="`${base}#/leaderboard`">Leaderboard</a>
      </nav>
    </div>
  </footer>
</template>
