<script setup>
const base = (import.meta.env && import.meta.env.BASE_URL) ? import.meta.env.BASE_URL : '/app/'
const homeHref = base.replace(/app\/?$/, '') || '/'
const logoSrc = `${base}llm-cake-logo.webp`
</script>

<template>
  <a
    class="brand-logo"
    :href="homeHref"
  >
    <img
      :src="logoSrc"
      alt="LLM Cake"
      width="256"
      height="144"
    >
  </a>
</template>
