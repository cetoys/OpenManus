import { useFrame } from '@react-three/fiber'
import confetti from 'canvas-confetti'
import { BALL, GRAVITY, HOOP, MATCH, TACKLE, TEAM, type TeamId } from '@/game/constants'
import { closestApproach } from '@/game/math'
import { addShake, getEntity, runtime, setCarrier, spawnBurst, type Entity } from '@/game/runtime'
import { fumbleBall } from '@/game/actions'
import { useGameStore } from '@/store/gameStore'

const TEAMS: TeamId[] = ['player', 'rival']

const G = Math.abs(GRAVITY[1])

/**
 * Where in the frame the ball crossed a horizontal plane, as a 0..1 fraction.
 *
 * The ball falls on a parabola, so guessing the moment from a straight line
 * between the frame's endpoints puts the crossing at the wrong *time* — and
 * since horizontal motion is unaccelerated, a wrong time means a wrong place.
 * The error scales with frame duration, so on a slow machine a ball that
 * physically dropped through the ring can be judged to have missed it.
 * Solving the vertical parabola instead makes the horizontal point exact.
 */
function planeCrossingFraction(prevY: number, nowY: number, planeY: number, dt: number): number {
  const linear = (prevY - planeY) / Math.max(prevY - nowY, 1e-6)
  if (dt <= 1e-4) return linear

  // Fit y(s) = prevY + v0*s - G*s^2/2 so that y(dt) === nowY.
  const v0 = (nowY - prevY + 0.5 * G * dt * dt) / dt
  const a = -0.5 * G
  const b = v0
  const c = prevY - planeY
  const disc = b * b - 4 * a * c
  if (disc < 0) return linear

  const root = Math.sqrt(disc)
  const candidates = [(-b + root) / (2 * a), (-b - root) / (2 * a)]
    .filter((t) => t >= 0 && t <= dt)
    .sort((x, y) => x - y)
  return candidates.length ? candidates[0] / dt : linear
}

// Scratch buffers so the per-frame proximity tests allocate nothing.
const _entityNow: [number, number, number] = [0, 0, 0]
const _carrierNow: [number, number, number] = [0, 0, 0]

/** Nearest opponent to a point — used to name the victim of a dunk. */
function nearestOpponentLabel(scoringTeam: TeamId, x: number, z: number): string {
  let best: string | null = null
  let bestDistance = Infinity
  runtime.entities.forEach((e) => {
    if (e.team === scoringTeam || !e.body) return
    const p = e.body.translation()
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < bestDistance) {
      bestDistance = d
      best = e.label
    }
  })
  return best ?? 'THE ENTIRE DEFENCE'
}

function celebrate(team: TeamId) {
  const color = TEAM[team].color
  const accent = TEAM[team].accent
  confetti({
    particleCount: team === 'player' ? 140 : 60,
    spread: 90,
    startVelocity: 45,
    origin: { y: 0.6 },
    colors: [color, accent, '#ffffff'],
    disableForReducedMotion: true,
  })
}

/**
 * Books a score from either path (dunk or shot): points, feed line, VFX,
 * confetti, stats, and the centre-court throw-in.
 */
function awardScore(
  team: TeamId,
  points: number,
  scorer: Entity | null,
  crossX: number,
  ringZ: number,
  now: number,
) {
  const store = useGameStore.getState()
  const isDunk = points >= MATCH.pointsDunk
  const label = scorer?.label ?? TEAM[team].name

  store.addScore(team, points)
  runtime.scoreLockUntil = now + 900
  setCarrier(null)
  runtime.captureCooldownUntil = now + 1200
  runtime.lastShooter = null

  if (isDunk) {
    store.pushFeed(
      `${label} DUNKED ON ${nearestOpponentLabel(team, crossX, ringZ)} [${points} PTS]`,
      'dunk',
    )
    addShake(2.2)
    spawnBurst(crossX, HOOP.y, ringZ, TEAM[team].color, 2.4)
    if (scorer?.isPlayer) store.bumpStat('dunks')
  } else {
    const range = Math.round(runtime.lastShotDistance)
    store.pushFeed(
      range >= MATCH.longRangeDistance
        ? `${label} DRAINS IT FROM ${range}M DOWNTOWN [${points} PTS]`
        : `${label} BANKS IT HOME [${points} PTS]`,
      'score',
    )
    addShake(0.7)
    spawnBurst(crossX, HOOP.y, ringZ, TEAM[team].color, 1.2)
    if (scorer?.isPlayer) store.bumpStat('longRange')
  }

  celebrate(team)

  // Throw-in at centre court.
  const ball = runtime.ballBody
  if (ball) {
    ball.setTranslation({ x: 0, y: 10, z: 0 }, true)
    ball.setLinvel({ x: 0, y: 0, z: 0 }, true)
    ball.setAngvel({ x: 0, y: 0, z: 0 }, true)
  }
  runtime.ballPos = [0, 10, 0]
  runtime.prevBallPos = [0, 10, 0]
}

/**
 * The match simulation tick: possession, tackles, scoring and the clock.
 *
 * It runs off the ball and vehicle transforms the physics components have
 * already written into `runtime`, so it needs no refs of its own and stays
 * decoupled from how any individual rig is implemented.
 */
export function GameLogic() {
  useFrame((_, rawDelta) => {
    // The simulation clamps its step hard for stability. The match clock must
    // not: capping it near the frame budget makes a 90-second match run long on
    // a slow GPU. The looser cap still keeps a backgrounded tab from jumping
    // the whole match away on the frame it comes back.
    const delta = Math.min(rawDelta, 1 / 30)
    // Real elapsed time. The crossing solves below fit a parabola across the
    // span between two recorded positions, and that span is real time — feeding
    // them the clamped simulation step makes the fit wrong by however much the
    // clamp bit, which on a struggling machine is most of the frame.
    const clockDelta = Math.min(rawDelta, 1)
    const store = useGameStore.getState()

    if (store.phase === 'countdown') {
      store.tickCountdown(clockDelta)
      return
    }
    if (!runtime.running) return

    store.tick(clockDelta)
    runtime.shake = Math.max(0, runtime.shake - delta * 2.4)

    const now = performance.now()
    const [bx, by, bz] = runtime.ballPos
    const [px, py, pz] = runtime.prevBallPos

    // --- Magnet capture ----------------------------------------------------
    if (!runtime.carrier && now >= runtime.captureCooldownUntil) {
      let closest: string | null = null
      let closestDistance: number = BALL.captureRadius
      runtime.entities.forEach((e) => {
        if (!e.body || e.stunnedUntil > now) return
        const p = e.body.translation()
        _entityNow[0] = p.x
        _entityNow[1] = p.y
        _entityNow[2] = p.z
        // Swept against both paths so a rig can't outrun the capture window.
        const d = closestApproach(e.prevPos, _entityNow, runtime.prevBallPos, runtime.ballPos)
        if (d < closestDistance) {
          closestDistance = d
          closest = e.id
        }
      })
      if (closest) {
        setCarrier(closest)
        runtime.tackleImmuneUntil = now + 220
        const grabbed = getEntity(closest)
        if (grabbed) store.pushFeed(`${grabbed.label} HAS THE ORB`, 'info')
      }
    }

    // --- Shot clock --------------------------------------------------------
    const held = getEntity(runtime.carrier)
    if (held?.body && now - runtime.carrierSince > MATCH.possessionSeconds * 1000) {
      const hp = held.body.translation()
      // Eject toward centre court so the ball comes back into play.
      fumbleBall(-hp.x, -hp.z, TACKLE.fumbleImpulse * 1.1)
      addShake(0.5)
      store.pushFeed(`SHOT CLOCK VIOLATION — ${held.label} COUGHS IT UP`, 'tackle')
    }

    // --- Tackle & fumble ---------------------------------------------------
    const carrier = getEntity(runtime.carrier)
    if (carrier?.body && now >= runtime.tackleImmuneUntil) {
      const cp = carrier.body.translation()
      const cv = carrier.body.linvel()

      runtime.entities.forEach((other) => {
        if (!runtime.carrier || other.id === carrier.id || other.team === carrier.team) return
        if (!other.body || other.stunnedUntil > now) return

        const op = other.body.translation()
        const dx = cp.x - op.x
        const dy = cp.y - op.y
        const dz = cp.z - op.z
        const distance = Math.hypot(dx, dy, dz)

        _entityNow[0] = op.x
        _entityNow[1] = op.y
        _entityNow[2] = op.z
        _carrierNow[0] = cp.x
        _carrierNow[1] = cp.y
        _carrierNow[2] = cp.z
        // Swept, so a high-speed hit still lands even on a long frame.
        if (closestApproach(other.prevPos, _entityNow, carrier.prevPos, _carrierNow) > TACKLE.radius) {
          return
        }

        // Only count velocity actually directed at the carrier: two rigs
        // drifting side by side at speed shouldn't dislodge anything.
        const len = distance || 1
        const ov = other.body.linvel()
        const closing =
          ((ov.x - cv.x) * dx + (ov.y - cv.y) * dy + (ov.z - cv.z) * dz) / len
        if (closing < TACKLE.minClosingSpeed) return

        fumbleBall(-dx, -dz, TACKLE.fumbleImpulse)
        addShake(carrier.isPlayer || other.isPlayer ? 1.1 : 0.4)
        spawnBurst(cp.x, cp.y, cp.z, '#ff2fd0', 1)

        store.pushFeed(`BRUTAL TACKLE: ${other.label} STRIPPED ${carrier.label}`, 'tackle')
        if (other.isPlayer) store.bumpStat('tackles')
        if (carrier.isPlayer) store.bumpStat('fumblesTaken')
      })
    }

    // --- Overdrive dunk: a carrying rig flies through its own ring ---------
    //
    // Tested on the *vehicle*, and in either direction. A boosted ramp launch
    // is still climbing when it reaches ring height, so a basketball-style
    // "must be descending" test would never fire here.
    const dunker = getEntity(runtime.carrier)
    if (dunker?.body && now >= runtime.scoreLockUntil) {
      const p = dunker.body.translation()
      const [ex, ey, ez] = dunker.prevPos
      const ringZ = HOOP.z * TEAM[dunker.team].attackZ
      const crossed = (ey - HOOP.y) * (p.y - HOOP.y) <= 0 && ey !== p.y

      if (crossed) {
        // Same parabolic solve as the ball: an airborne rig is in free flight,
        // so a straight-line guess misplaces the crossing by more the longer
        // the frame — enough, on a slow machine, to miss a ring it flew through.
        const k = planeCrossingFraction(ey, p.y, HOOP.y, clockDelta)
        const cx = ex + (p.x - ex) * k
        const cz = ez + (p.z - ez) * k
        if (Math.hypot(cx, cz - ringZ) <= HOOP.ringRadius) {
          awardScore(dunker.team, MATCH.pointsDunk, dunker, cx, ringZ, now)
        }
      }
    }

    // --- Shot: a loose ball drops through a ring ---------------------------
    if (now >= runtime.scoreLockUntil && py > HOOP.y && by <= HOOP.y) {
      // Solve the exact plane crossing so a fast ball can't skip the test.
      const t = planeCrossingFraction(py, by, HOOP.y, clockDelta)
      const cx = px + (bx - px) * t
      const cz = pz + (bz - pz) * t

      for (const team of TEAMS) {
        const ringZ = HOOP.z * TEAM[team].attackZ
        if (Math.hypot(cx, cz - ringZ) > HOOP.ringRadius) continue

        // A held ball crossing downward is a dunk the vehicle test may have
        // missed (the ball rides above the rig); otherwise it's a shot.
        const holder = getEntity(runtime.carrier)
        const scorer = holder ?? getEntity(runtime.lastShooter)
        const points = holder ? MATCH.pointsDunk : MATCH.pointsLongRange
        awardScore(scorer?.team ?? team, points, scorer, cx, ringZ, now)
        break
      }
    }

    // Remember where every rig was, for next frame's crossing tests.
    runtime.entities.forEach((e) => {
      if (!e.body) return
      const p = e.body.translation()
      e.prevPos[0] = p.x
      e.prevPos[1] = p.y
      e.prevPos[2] = p.z
    })
  })

  return null
}
