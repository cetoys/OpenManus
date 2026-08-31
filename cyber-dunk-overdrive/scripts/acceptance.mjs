/**
 * End-to-end acceptance suite for CYBER DUNK: OVERDRIVE.
 *
 * Drives a real browser through a full match — driving, boosting, jumping, the
 * EMP, shooting, an Overdrive Dunk off the ramp, unattended bot play, the
 * clock running out and the post-match screen — and asserts the gameplay
 * invariants that are easy to break by accident (a rig escaping the arena,
 * the ball becoming uncapturable, shots that never fall through the ring).
 *
 * Usage:
 *   npm run dev            # in one terminal
 *   npm run test:e2e       # in another
 *
 * Env:
 *   GAME_URL   dev server URL (default http://localhost:5173/)
 *   SHOT       screenshot output path (default ./acceptance.png)
 *   CHROMIUM   explicit browser binary, if Playwright's own isn't installed
 */
import { chromium } from 'playwright'

const URL = process.env.GAME_URL || 'http://localhost:5173/'
const errors = []
const checks = []
const ok = (name, cond, detail = '') => { checks.push({ name, pass: Boolean(cond), detail }); return Boolean(cond) }

const browser = await chromium.launch({
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
  // Software rendering so the suite runs on headless CI boxes with no GPU.
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
  ],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 860 } })
page.on('console', (m) => {
  // Blocked webfonts in the sandbox aren't game failures; JS errors are.
  if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300))
})
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message).slice(0, 300)))

await page.goto(URL, { waitUntil: 'load', timeout: 60000 })
await page.waitForSelector('canvas', { timeout: 30000 })
await page.waitForFunction(() => Boolean(window.__CYBERDUNK__), null, { timeout: 30000 })
await page.waitForTimeout(2500)

const G = () => page.evaluate(() => {
  const { runtime, useGameStore } = window.__CYBERDUNK__
  const g = useGameStore.getState()
  const P = runtime.entities.get('player')
  const v = P?.body?.linvel(); const t = P?.body?.translation()
  return { phase: g.phase, score: g.score, timeLeft: +g.timeLeft.toFixed(1), stats: g.stats,
    feed: g.feed.map(f => f.text), carrier: runtime.carrier, ball: runtime.ballPos.map(n => +n.toFixed(1)),
    playerSpeed: v ? +Math.hypot(v.x, v.z).toFixed(1) : null,
    playerPos: t ? [+t.x.toFixed(1), +t.y.toFixed(1), +t.z.toFixed(1)] : null,
    boost: P ? Math.round(P.boost) : null, entities: runtime.entities.size,
    empReady: runtime.empReadyAt <= performance.now(),
    rigs: [...runtime.entities.values()].map(e => { const q = e.body.translation()
      return { id: e.id, state: e.aiState, pos: [q.x, q.y, q.z] } }) }
})

// Puts the player alone in a clear lane so measurements aren't polluted by a scrum.
const isolate = (x, z, yaw = 0) => page.evaluate(({ x, z, yaw }) => {
  const { runtime } = window.__CYBERDUNK__
  const P = runtime.entities.get('player')
  P.body.setTranslation({ x, y: 1.4, z }, true)
  P.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true)
  P.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
  P.stunnedUntil = 0; P.boost = 100
  runtime.entities.forEach(e => { if (e.id !== 'player') e.body.setTranslation({ x: 28, y: 1.4, z: -52 }, true) })
}, { x, z, yaw })

ok('entities registered', (await G()).entities === 5, `${(await G()).entities} rigs`)
ok('starts on the menu', (await G()).phase === 'menu')

await page.getByRole('button', { name: /drop in/i }).click()
await page.waitForTimeout(600)
ok('clicking Drop In starts the countdown', (await G()).phase === 'countdown')
await page.waitForTimeout(3600)
ok('countdown hands off to live play', (await G()).phase === 'playing')

// --- Driving ---------------------------------------------------------------
await isolate(-31, -44)
await page.keyboard.down('w'); await page.waitForTimeout(1800)
const cruise = await G()
await page.keyboard.down('Shift'); await page.waitForTimeout(1600)
const boosted = await G()
await page.keyboard.up('Shift'); await page.keyboard.up('w')
ok('W reaches cruising speed', cruise.playerSpeed > 24, `${cruise.playerSpeed} m/s`)
ok('Shift boosts past cruise', boosted.playerSpeed > cruise.playerSpeed + 8, `${cruise.playerSpeed} -> ${boosted.playerSpeed} m/s`)
ok('boost drains the gauge', boosted.boost < 70, `${boosted.boost}%`)

await isolate(-31, -44)
await page.keyboard.down('w'); await page.waitForTimeout(700)
await page.keyboard.down('a'); await page.waitForTimeout(1400)
await page.keyboard.up('a'); await page.keyboard.up('w')
const steered = await G()
ok('A steers off the straight line', Math.abs(steered.playerPos[0] + 31) > 3, `x moved to ${steered.playerPos[0]}`)

await isolate(-31, -44)
await page.waitForTimeout(800)   // let the rig settle onto the floor first
await page.keyboard.press('Space')
let peakY = 0
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(110)
  peakY = Math.max(peakY, (await G()).playerPos[1])
}
ok('Space jumps', peakY > 1.6, `peak y=${peakY.toFixed(2)}`)

// --- EMP -------------------------------------------------------------------
await page.waitForTimeout(900)
await page.keyboard.press('f'); await page.waitForTimeout(1400)
const emp = await G()
ok('F fires the EMP and starts its cooldown', emp.stats.empsFired === 1 && !emp.empReady)

// --- Shooting --------------------------------------------------------------
let made = 0
for (const z of [4, 12, 20, 26]) {
  await isolate(0, z)
  await page.evaluate(() => { const r = window.__CYBERDUNK__.runtime
    window.__CYBERDUNK__.setCarrier('player')
    r.scoreLockUntil = 0; r.captureCooldownUntil = 0
    window.__CYBERDUNK__.useGameStore.setState({ score: { player: 0, rival: 0 } }) })
  await page.waitForTimeout(900)   // let the ball snap into the carry position
  await page.keyboard.press('e')
  await page.waitForTimeout(2400)
  if ((await G()).score.player === 3) made++
}
ok('shots drop through the ring for 3', made === 4, `${made}/4 made`)

// --- Overdrive dunk --------------------------------------------------------
await isolate(0, 8)
await page.evaluate(() => { const r = window.__CYBERDUNK__.runtime
  window.__CYBERDUNK__.setCarrier('player')
  r.scoreLockUntil = 0; r.lastShooter = null
  window.__CYBERDUNK__.useGameStore.setState({ score: { player: 0, rival: 0 }, feed: [] }) })
await page.waitForTimeout(600)
await page.keyboard.down('w'); await page.keyboard.down('Shift')
let dunk = null
let throwIn = null
for (let i = 0; i < 26; i++) {
  await page.waitForTimeout(190)
  const s = await G()
  if (s.score.player >= 6 && !throwIn) { dunk = s; throwIn = s.ball }
}
await page.keyboard.up('Shift'); await page.keyboard.up('w')
dunk = dunk || (await G())
ok('ramp launch scores an Overdrive Dunk for 6', dunk.score.player === 6, JSON.stringify(dunk.score))
ok('dunk lands in the feed', dunk.feed.some(f => /DUNKED ON/.test(f)), dunk.feed[0])
ok('dunk counted in stats', dunk.stats.dunks >= 1)
ok('ball throws in at centre court after a score', throwIn !== null && Math.abs(throwIn[0]) < 14 && Math.abs(throwIn[2]) < 16, JSON.stringify(throwIn))

// --- Unattended play -------------------------------------------------------
await page.evaluate(() => {
  const { runtime, useGameStore } = window.__CYBERDUNK__
  window.__CYBERDUNK__.setCarrier(null)
  runtime.ballBody.setTranslation({ x: 0, y: 6, z: 0 }, true)
  let i = 0
  runtime.entities.forEach(e => { e.body.setTranslation({ x: (i % 3 - 1) * 11, y: 1.4, z: i++ < 2 ? -20 : 20 }, true) })
  useGameStore.setState({ score: { player: 0, rival: 0 }, timeLeft: 26 })
})
let sawCarrier = false, sawHighSpeed = false, everStranded = 0
for (let i = 0; i < 9; i++) {
  await page.waitForTimeout(2600)
  const s = await G()
  if (s.carrier) sawCarrier = true
  const far = s.rigs.filter(r => Math.abs(r.pos[0]) > 36 || Math.abs(r.pos[2]) > 60 || r.pos[1] < -1)
  if (far.length) everStranded++
  if (s.playerSpeed !== null) sawHighSpeed = true
}
ok('bots take possession unattended', sawCarrier)
ok('no rig ever escapes the arena shell', everStranded === 0)
ok('simulation still running', sawHighSpeed)

// --- Match end + post-game -------------------------------------------------
await page.waitForFunction(() => window.__CYBERDUNK__.useGameStore.getState().phase === 'ended', null, { timeout: 40000 })
  .then(() => ok('match ends when the clock expires', true))
  .catch(() => ok('match ends when the clock expires', false, 'timed out'))

await page.waitForTimeout(500)
ok('victory/defeat screen appears', await page.locator('text=/victory|defeat|stalemate/i').first().isVisible())
const copyBtn = page.getByRole('button', { name: /copy match highlight link/i })
ok('highlight link button is present', await copyBtn.isVisible())
await page.context().grantPermissions(['clipboard-write', 'clipboard-read']).catch(() => {})
await copyBtn.click(); await page.waitForTimeout(400)
ok('copy button confirms', await page.locator('text=/link copied/i').first().isVisible().catch(() => false))
await page.getByRole('button', { name: /rematch/i }).click()
await page.waitForTimeout(700)
const re = await G()
ok('rematch resets the score and clock', re.score.player === 0 && re.score.rival === 0 && re.timeLeft > 80,
   JSON.stringify({ score: re.score, t: re.timeLeft }))

ok('no JavaScript errors for the whole session', errors.length === 0, errors.slice(0, 4).join(' | '))
const shot = await page.screenshot({ path: process.env.SHOT || 'acceptance.png' })
ok('scene renders', shot.length > 40000, `${Math.round(shot.length / 1024)} KB`)

console.log('\n============ ACCEPTANCE ============')
for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? `  (${c.detail})` : ''}`)
const failed = checks.filter(c => !c.pass)
console.log(`\n${checks.length - failed.length}/${checks.length} passed`)
await browser.close()
process.exit(failed.length ? 1 : 0)
