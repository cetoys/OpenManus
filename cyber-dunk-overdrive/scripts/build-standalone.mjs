/**
 * Packages the production build into a single self-contained HTML file.
 *
 * Everything — the Three.js/Rapier bundle (Rapier's WASM is already inlined as
 * base64 by rapier3d-compat), the compiled stylesheet — ends up in one file, so
 * the game can be opened straight from disk or embedded somewhere that serves a
 * single page and blocks external asset requests.
 *
 * Emits two files into dist-standalone/:
 *   cyber-dunk-overdrive.html   full document, for opening locally
 *   artifact.html               body-only fragment, for hosts that supply their
 *                               own <!doctype>/<head>/<body> wrapper
 *
 * Run `npm run build` first, or just use `npm run build:standalone`.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = join(root, 'dist')
const outDir = join(root, 'dist-standalone')

const assets = readdirSync(join(distDir, 'assets'))
const jsName = assets.find((f) => f.endsWith('.js'))
const cssName = assets.find((f) => f.endsWith('.css'))
if (!jsName || !cssName) {
  throw new Error('No built assets found in dist/assets — run `npm run build` first.')
}

const js = readFileSync(join(distDir, 'assets', jsName), 'utf8')
const css = readFileSync(join(distDir, 'assets', cssName), 'utf8')

// Inlining into a <script> element ends the script at the first literal
// "</script" in the text, wherever it appears. The bundle has none today; bail
// loudly rather than silently emitting a broken page if that ever changes.
for (const [label, text] of [['JS', js], ['CSS', css]]) {
  if (/<\/script/i.test(text) || /<!--/.test(text)) {
    throw new Error(`${label} bundle contains a sequence that cannot be inlined verbatim`)
  }
}

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700;900&family=Rajdhani:wght@500;600;700&display=swap" rel="stylesheet">`

// The game commits to a single dark arcade look, so it paints its own ground
// rather than following a host theme. These rules only re-assert the full-bleed
// height chain, which a wrapper's own reset could otherwise leave collapsed.
const FRAME_CSS = `
html, body { height: 100%; margin: 0; background: #04060f; }
#root { height: 100%; min-height: 100dvh; background: #04060f; }
#boot-fallback {
  position: fixed; inset: 0; display: none; place-items: center;
  background: #04060f; color: #dbeafe; padding: 2rem; z-index: 50;
  font-family: 'Rajdhani', system-ui, sans-serif;
}
#boot-fallback[data-shown='true'] { display: grid; }
#boot-fallback div { max-width: 34rem; text-align: center; }
#boot-fallback h2 {
  font-family: 'Orbitron', system-ui, sans-serif; font-size: 1.5rem; margin: 0 0 .75rem;
  color: #22e4ff; text-shadow: 0 0 12px rgba(34,228,255,.5); letter-spacing: .04em;
}
#boot-fallback p { margin: 0 0 .75rem; line-height: 1.6; color: #93a4c4; }
#boot-fallback code { color: #ffb020; font-family: ui-monospace, monospace; }`

// The physics engine needs WebAssembly. A sandbox that withholds it can only
// fail at runtime, so say so plainly instead of leaving a black rectangle.
const WATCHDOG = `
(function () {
  var el = function () { return document.getElementById('boot-fallback') }
  var show = function () { var n = el(); if (n) n.setAttribute('data-shown', 'true') }
  var wasmOk = true
  try { new WebAssembly.Module(new Uint8Array([0,97,115,109,1,0,0,0])) }
  catch (e) { wasmOk = false }
  if (!wasmOk) { document.addEventListener('DOMContentLoaded', show); setTimeout(show, 0); return }
  window.addEventListener('unhandledrejection', function (e) {
    var m = String((e.reason && (e.reason.message || e.reason)) || '')
    if (/wasm|WebAssembly/i.test(m)) show()
  })
  // Nothing rendered after a generous grace period means it never booted.
  setTimeout(function () { if (!document.querySelector('#root canvas')) show() }, 20000)
})();`

const FALLBACK_HTML = `<div id="boot-fallback">
  <div>
    <h2>Can't start the arena</h2>
    <p>This browser or embedding sandbox is blocking <strong>WebAssembly</strong>, which the Rapier physics engine needs to run.</p>
    <p>Download <code>cyber-dunk-overdrive.html</code> and open it directly in Chrome, Edge, Firefox or Safari — it is fully self-contained and will run offline.</p>
  </div>
</div>`

const body = [
  `<title>Cyber Dunk Overdrive</title>`,
  FONTS,
  `<style>${css}</style>`,
  `<style>${FRAME_CSS}</style>`,
  `<div id="root"></div>`,
  FALLBACK_HTML,
  `<noscript><p style="color:#dbeafe;font-family:sans-serif;padding:2rem">Cyber Dunk: Overdrive needs JavaScript.</p></noscript>`,
  `<script>${WATCHDOG}</script>`,
  `<script type="module">${js}</script>`,
].join('\n')

const fullDoc = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta name="description" content="A high-octane 3D arcade sports game: basketball, gridiron and kart racing collide in a neon arena.">
<title>Cyber Dunk Overdrive</title>
${FONTS}
<style>${css}</style>
<style>${FRAME_CSS}</style>
</head>
<body>
<div id="root"></div>
${FALLBACK_HTML}
<noscript><p style="color:#dbeafe;font-family:sans-serif;padding:2rem">Cyber Dunk: Overdrive needs JavaScript.</p></noscript>
<script>${WATCHDOG}</script>
<script type="module">${js}</script>
</body>
</html>`

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'artifact.html'), body)
writeFileSync(join(outDir, 'cyber-dunk-overdrive.html'), fullDoc)

const mb = (s) => (Buffer.byteLength(s) / 1024 / 1024).toFixed(2) + ' MB'
console.log(`artifact.html                ${mb(body)}`)
console.log(`cyber-dunk-overdrive.html    ${mb(fullDoc)}`)
