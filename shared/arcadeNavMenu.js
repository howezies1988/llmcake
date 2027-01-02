// Framework-independent navigation menu shared by the React homepage and the Vue bakery.
export function watchNavEscape(close) {
  const onKey = (event) => {
    if (event.key === 'Escape') close()
  }
  globalThis.window.addEventListener('keydown', onKey)
  return () => globalThis.window.removeEventListener('keydown', onKey)
}

// The wrapper does not affect flex layout: its items remain part of the parent menu.
export function mountArcadeNavItems(host, initial) {
  let options = initial
  const doc = host.ownerDocument
  const nodes = new Map()
  host.classList.add('arcade-nav-items')

  function attr(el, name, value) {
    if (value === undefined || value === null) el.removeAttribute(name)
    else if (el.getAttribute(name) !== String(value)) el.setAttribute(name, String(value))
  }

  function update(next) {
    options = next
    const keep = new Set()
    options.items.forEach((item, index) => {
      keep.add(item.key)
      const tag = item.href !== undefined ? 'a' : 'button'
      let el = nodes.get(item.key)
      if (el && el.tagName.toLowerCase() !== tag) {
        el.remove()
        el = null
      }
      if (!el) {
        el = doc.createElement(tag)
        el.addEventListener('click', (event) => {
          const current = options.items.find((x) => x.key === item.key)
          if (current && options.onSelect) options.onSelect(current, event)
        })
        el.addEventListener('keydown', (event) => {
          const current = options.items.find((x) => x.key === item.key)
          if (current && options.onKeyDown) options.onKeyDown(current, event)
        })
        nodes.set(item.key, el)
      }
      el.className = 'arcade-nav-link' + (item.className ? ' ' + item.className : '')
      if (tag === 'button') el.type = 'button'
      attr(el, 'href', item.href)
      if (el.textContent !== item.label) el.textContent = item.label
      for (const [name, value] of Object.entries(item.attrs || {})) attr(el, name, value)
      if (host.children[index] !== el) host.insertBefore(el, host.children[index] || null)
    })
    for (const [key, el] of nodes) {
      if (!keep.has(key)) {
        el.remove()
        nodes.delete(key)
      }
    }
  }

  update(initial)
  return {
    update,
    destroy() {
      for (const el of nodes.values()) el.remove()
      nodes.clear()
      host.classList.remove('arcade-nav-items')
    },
  }
}
