// Shared human-facing header. details/summary works without JavaScript.
import { BAKERY_SECTIONS } from '../../shared/bakerySections.js';

const SITE = 'https://fremen-labs.github.io/llmcake/';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const PAGE_HEADER_CSS =
  'body{font-family:ui-sans-serif,system-ui,sans-serif;max-width:860px;margin:0 auto;padding:0 1rem 2rem;line-height:1.5;color:#f6ebd4;background:#0b0614;box-sizing:border-box}' +
  'a{color:#cbbfff}pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;background:#161022;border:1px solid rgba(255,255,255,.1);border-radius:.875rem;padding:1rem}' +
  '.cake-page-header{display:flex;align-items:center;justify-content:space-between;gap:1rem;position:relative;padding:.75rem 0;margin-bottom:1rem;border-bottom:1px solid rgba(255,255,255,.1)}' +
  '.cake-page-logo{display:inline-flex;align-items:center;text-decoration:none;color:#f6ebd4;font-weight:800}' +
  '.cake-page-logo img{display:block;width:8rem;height:4rem;object-fit:contain}' +
  '.cake-page-menu>summary{display:flex;align-items:center;justify-content:center;width:44px;height:44px;list-style:none;cursor:pointer;border:1px solid rgba(255,255,255,.1);border-radius:.35rem;background:#161022;box-sizing:border-box}' +
  '.cake-page-menu>summary::-webkit-details-marker{display:none}' +
  '.cake-page-menu>summary:focus-visible,.cake-page-menu a:focus-visible,.cake-page-logo:focus-visible{outline:3px solid #3ce0ff;outline-offset:2px}' +
  '.cake-page-menu nav{position:absolute;right:0;top:100%;z-index:20;min-width:13rem;padding:.5rem;background:#211830;border:1px solid rgba(255,255,255,.1);border-radius:.5rem;box-shadow:0 .5rem 1.5rem rgba(0,0,0,.35)}' +
  '.cake-page-menu nav a{display:block;padding:.6rem .75rem;color:#f6ebd4;text-decoration:none}' +
  '.cake-page-menu nav a:hover{background:#3b3054}';

export function pageHeader(url, data) {
  let bot = '';
  if (data && typeof data.bot_id === 'string') bot = data.bot_id;
  if (!bot && url) {
    const match = url.pathname.match(/^\/bot\/([^/]+)\/?$/);
    if (match) {
      try { bot = decodeURIComponent(match[1]); } catch { bot = ''; }
    }
    if (!bot) bot = url.searchParams.get('bot') || url.searchParams.get('bot_id') || '';
  }
  const suffix = bot && bot !== 'default' ? '&bot=' + encodeURIComponent(bot) : '';
  const links = [['Home', SITE + (suffix ? '?bot=' + encodeURIComponent(bot) : '')]];
  for (const [id, label] of BAKERY_SECTIONS) links.push([label, SITE + 'app/#/?tab=' + id + suffix]);
  return '<header class="cake-page-header">' +
    '<a class="cake-page-logo" href="' + esc(SITE) + '"><img src="' + esc(SITE + 'app/llm-cake-logo.webp') + '" alt="LLM Cake" width="128" height="64"></a>' +
    '<details class="cake-page-menu"><summary aria-label="Open menu" data-testid="worker-menu-toggle">' +
    '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"></path></svg>' +
    '</summary><nav aria-label="Bakery sections">' +
    links.map(([label, href]) => '<a href="' + esc(href) + '">' + esc(label) + '</a>').join('') +
    '</nav></details></header>';
}
