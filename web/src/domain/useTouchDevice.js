import { onMounted, onUnmounted, ref } from 'vue'

export function detectTouchDevice() {
  if (typeof globalThis.window === 'undefined') return false
  const win = globalThis.window
  const nav = globalThis.navigator
  if (typeof win.matchMedia === 'function') {
    if (win.matchMedia('(pointer: coarse)').matches) return true
    if (win.matchMedia('(any-pointer: coarse)').matches) return true
  }
  if (nav && Number(nav.maxTouchPoints) > 0) return true
  if ('ontouchstart' in win) return true
  return false
}

export function useTouchDevice() {
  const isTouch = ref(detectTouchDevice())
  const isLandscape = ref(
    typeof globalThis.window !== 'undefined'
      ? globalThis.window.innerWidth > globalThis.window.innerHeight
      : false,
  )
  const isCompact = ref(
    typeof globalThis.window !== 'undefined'
      ? Math.min(globalThis.window.innerWidth, globalThis.window.innerHeight) <= 560 ||
        globalThis.window.innerWidth <= 900
      : false,
  )

  let mqlCoarse = null

  function updateViewport() {
    const win = globalThis.window
    if (!win) return
    isLandscape.value = win.innerWidth > win.innerHeight
    isCompact.value = Math.min(win.innerWidth, win.innerHeight) <= 560 || win.innerWidth <= 900
    if (!isTouch.value && detectTouchDevice()) {
      isTouch.value = true
    }
  }

  function onFirstTouch() {
    isTouch.value = true
  }

  onMounted(() => {
    updateViewport()
    const win = globalThis.window
    if (!win) return
    win.addEventListener('resize', updateViewport, { passive: true })
    win.addEventListener('orientationchange', updateViewport, { passive: true })
    win.addEventListener('touchstart', onFirstTouch, { passive: true, once: true })
    if (typeof win.matchMedia === 'function') {
      mqlCoarse = win.matchMedia('(any-pointer: coarse)')
      if (typeof mqlCoarse.addEventListener === 'function') {
        mqlCoarse.addEventListener('change', updateViewport)
      }
    }
  })

  onUnmounted(() => {
    const win = globalThis.window
    if (!win) return
    win.removeEventListener('resize', updateViewport)
    win.removeEventListener('orientationchange', updateViewport)
    win.removeEventListener('touchstart', onFirstTouch)
    if (mqlCoarse && typeof mqlCoarse.removeEventListener === 'function') {
      mqlCoarse.removeEventListener('change', updateViewport)
    }
  })

  return { isTouch, isLandscape, isCompact }
}
