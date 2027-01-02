// Adds navigation inside full-screen views, where the normal page header is hidden.
import { BAKERY_SECTIONS } from './bakerySections.js';

function currentBot() {
  const search = new URLSearchParams(window.location.search);
  const hash = window.location.hash;
  const inner = new URLSearchParams(hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '');
  let bot = search.get('bot') || search.get('bot_id') || inner.get('bot') || inner.get('bot_id') || '';
  if (!bot && hash.startsWith('#/bot/')) {
    try { bot = decodeURIComponent(hash.slice(6).split('?')[0]); } catch { bot = ''; }
  }
  return bot && bot !== 'default' ? bot : '';
}

export function installFullscreenMenus(paths, doc = document) {
  const observed = new WeakSet();
  let queued = false;

  function build() {
    const host = doc.createElement('div');
    host.className = 'fullscreen-site-menu';
    host.setAttribute('data-testid', 'fullscreen-site-menu');
    host.style.cssText = 'position:fixed;top:.5rem;right:.5rem;z-index:2147483000;margin:0;';
    const details = doc.createElement('details');
    const summary = doc.createElement('summary');
    summary.setAttribute('aria-label', 'Open section menu');
    summary.className = 'arcade-menu-btn';
    summary.setAttribute('data-testid', 'fullscreen-menu-toggle');
    summary.style.cssText = 'display:flex;align-items:center;justify-content:center;width:44px;height:44px;box-sizing:border-box;cursor:pointer;list-style:none;background:#161022;color:#f6ebd4;border:1px solid rgba(255,255,255,.1);border-radius:.35rem;';
    summary.innerHTML = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    const nav = doc.createElement('nav');
    nav.setAttribute('aria-label', 'Bakery sections');
    nav.style.cssText = 'position:absolute;right:0;top:calc(100% + .25rem);min-width:12rem;max-height:70vh;overflow:auto;padding:.5rem;background:#211830;border:1px solid rgba(255,255,255,.1);border-radius:.5rem;box-shadow:0 .5rem 1.5rem rgba(0,0,0,.35);';

    function refresh() {
      const bot = currentBot();
      nav.replaceChildren();
      const links = [['Home', paths.home], ...BAKERY_SECTIONS.map(([id, label]) => [
        label, paths.app + '#/?tab=' + id + (bot ? '&bot=' + encodeURIComponent(bot) : ''),
      ])];
      for (const [label, href] of links) {
        const a = doc.createElement('a');
        a.href = href;
        a.textContent = label;
        a.style.cssText = 'display:block;padding:.6rem .75rem;color:#f6ebd4;text-decoration:none;font-family:system-ui,sans-serif;';
        a.addEventListener('click', () => {
          details.open = false;
          if (doc.fullscreenElement && doc.exitFullscreen) void doc.exitFullscreen();
          const stage = host.closest('.avatar-stage');
          const exit = stage && stage.querySelector('.stage-fullscreen-exit');
          if (exit) exit.click();
        });
        nav.appendChild(a);
      }
    }
    refresh();
    details.addEventListener('toggle', () => {
      summary.setAttribute('aria-label', details.open ? 'Close section menu' : 'Open section menu');
      if (details.open) refresh();
    });
    for (const type of ['pointerdown', 'touchstart', 'wheel', 'dblclick']) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }
    details.append(summary, nav);
    host.appendChild(details);
    return host;
  }

  function attach(container) {
    if (!container) return;
    for (const child of container.children) {
      if (child.classList && child.classList.contains('fullscreen-site-menu')) return;
    }
    container.appendChild(build());
  }

  function scan(root) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)) return;
    if (root.nodeType !== 1 && !observed.has(root)) {
      observed.add(root);
      new MutationObserver(onMutations).observe(root, { childList: true, subtree: true });
    }
    if (root.matches && root.matches('.stage-fullscreen-bar')) attach(root);
    for (const bar of root.querySelectorAll('.stage-fullscreen-bar')) attach(bar);
    if (root.shadowRoot) scan(root.shadowRoot);
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) observeShadow(el.shadowRoot);
    }
    const full = doc.fullscreenElement;
    if (full && full !== doc.documentElement && !full.querySelector('.stage-fullscreen-bar .fullscreen-site-menu')) {
      attach(full);
      for (const child of full.children) {
        if (child.classList && child.classList.contains('fullscreen-site-menu')) child.dataset.nativeFullscreen = 'true';
      }
    }
  }

  function observeShadow(root) {
    if (!observed.has(root)) scan(root);
  }

  const pending = new Set();
  function onMutations(records) {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType === 1) pending.add(node);
      }
    }
    if (pending.size) schedule();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(() => {
      queued = false;
      const nodes = [...pending];
      pending.clear();
      for (const node of nodes) {
        if (node.isConnected) scan(node);
      }
    });
  }

  doc.addEventListener('llmcake:shadow-root', (event) => {
    const root = event.target && event.target.shadowRoot;
    if (root) observeShadow(root);
  });
  scan(doc);

  doc.addEventListener('fullscreenchange', () => {
    for (const menu of doc.querySelectorAll('[data-native-fullscreen="true"]')) {
      if (menu.parentElement !== doc.fullscreenElement) menu.remove();
    }
    if (doc.fullscreenElement) pending.add(doc.fullscreenElement);
    schedule();
  });
}
