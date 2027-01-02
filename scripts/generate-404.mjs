// GitHub Pages serves 404.html for unknown paths.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BAKERY_SECTIONS } from '../shared/bakerySections.js';

const out = process.argv[2] || 'web/dist';
const raw = process.env.PAGES_BASE || '/';
const base = raw.endsWith('/') ? raw : raw + '/';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const links = [['Home', base], ...BAKERY_SECTIONS.map(([id, label]) => [label, base + 'app/#/?tab=' + id])];

const html = '<!doctype html>' +
'<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">' +
'<title>Page not found — LLM Cake</title><style>' +
'*{box-sizing:border-box}body{margin:0;background:#0b0614;color:#f6ebd4;font-family:system-ui,sans-serif;line-height:1.5}' +
'header,main{max-width:1280px;margin:auto;padding:1rem}header{display:flex;align-items:center;justify-content:space-between;gap:1rem;position:relative}' +
'header img{display:block;width:128px;height:64px;object-fit:contain}' +
'summary{display:flex;align-items:center;justify-content:center;width:44px;height:44px;list-style:none;cursor:pointer;background:#161022;border:1px solid rgba(255,255,255,.1);border-radius:.35rem}' +
'summary::-webkit-details-marker{display:none}summary:focus-visible,a:focus-visible{outline:3px solid #3ce0ff;outline-offset:2px}' +
'nav{position:absolute;right:1rem;top:100%;z-index:10;min-width:13rem;padding:.5rem;background:#211830;border:1px solid rgba(255,255,255,.1);border-radius:.5rem}' +
'nav a{display:block;padding:.6rem .75rem;color:#f6ebd4;text-decoration:none}nav a:hover{background:#3b3054}' +
'main{padding-top:3rem}a{color:#cbbfff}' +
'</style></head><body><header><a href="' + esc(base) + '"><img src="' + esc(base + 'app/llm-cake-logo.webp') + '" alt="LLM Cake" width="128" height="64"></a>' +
'<details><summary aria-label="Open menu" data-testid="not-found-menu-toggle"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg></summary>' +
'<nav aria-label="Bakery sections">' + links.map(([label, href]) => '<a href="' + esc(href) + '">' + label + '</a>').join('') + '</nav></details></header>' +
'<main><h1>Page not found</h1><p>This page may have moved, or the link may be wrong.</p><p><a href="' + esc(base) + '">Go to the homepage</a></p></main></body></html>';

writeFileSync(join(out, '404.html'), html + String.fromCharCode(10));
