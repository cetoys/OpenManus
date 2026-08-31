/**
 * Ball-possession verbs shared by the player rig and the bots.
 *
 * Keeping these here (rather than in the components) means a fumble caused by a
 * tackle, an EMP or a manual pass all take exactly the same code path, so the
 * ball can never end up in an inconsistent state.
 */
import { BALL, EMP, GRAVITY, HOOP, TACKLE, TEAM, type TeamId } from './constants'
import { clamp, randRange } from './math'
import {
  addShake,
  getEntity,
  runtime,
  setCarrier,
  spawnBurst,
  spawnShockwave,
  type Entity,
} from './runtime'

const G = Math.abs(GRAVITY[1])

/** Shots are aimed at the ring centre itself. */
function aimPoint(team: TeamId): [number, number, number] {
  return [0, HOOP.y, HOOP.z * TEAM[team].attackZ]
}

/**
 * Shortest flight time that still arrives on the *descending* branch.
 *
 * A direct-fire solve reaches the ring while the ball is still climbing, so it
 * sails over and only falls back to ring height many metres downrange — no
 * downward crossing, no basket. Forcing a lob makes the ball drop through.
 */
function minimumLobTime(rise: number): number {
  return 1.5 * Math.sqrt((2 * Math.max(rise, 0.5)) / G)
}

/**
 * Launches the held ball on a ballistic arc toward the shooting team's hoop.
 * `spread` adds inaccuracy in metres at the target — bots use it, the player
 * gets a clean solve.
 *
 * Returns the horizontal distance the shot was taken from, or null if the
 * entity was not actually holding the ball.
 */
export function shootBall(entityId: string, spread = 0): number | null {
  const entity = getEntity(entityId)
  const ball = runtime.ballBody
  if (!entity || !ball || runtime.carrier !== entityId) return null

  const p = ball.translation()
  const [tx, ty, tz] = aimPoint(entity.team)
  const targetX = tx + randRange(-spread, spread)
  const targetZ = tz + randRange(-spread, spread)

  const dx = targetX - p.x
  const dz = targetZ - p.z
  const dy = ty - p.y
  const horizontal = Math.hypot(dx, dz)

  const flight = Math.max(horizontal / BALL.shootHorizontalSpeed, minimumLobTime(dy))
  let vx = dx / flight
  let vz = dz / flight
  let vy = (dy + 0.5 * G * flight * flight) / flight

  const speed = Math.hypot(vx, vy, vz)
  const maxSpeed = 62
  if (speed > maxSpeed) {
    const k = maxSpeed / speed
    vx *= k
    vy *= k
    vz *= k
  }

  setCarrier(null)
  runtime.captureCooldownUntil = performance.now() + BALL.captureCooldown
  runtime.lastShooter = entityId
  runtime.lastShotDistance = horizontal
  ball.setLinvel({ x: vx, y: vy, z: vz }, true)
  ball.setAngvel({ x: randRange(-6, 6), y: randRange(-6, 6), z: randRange(-6, 6) }, true)
  entity.thrust = Math.max(entity.thrust, 0.4)

  return horizontal
}

/**
 * Knocks the ball loose in a given direction and stuns whoever was carrying it.
 * Used by tackles and by the EMP shockwave.
 */
export function fumbleBall(dirX: number, dirZ: number, power: number = TACKLE.fumbleImpulse) {
  const ball = runtime.ballBody
  const carrier = getEntity(runtime.carrier)
  if (!ball) return

  const len = Math.hypot(dirX, dirZ) || 1
  const nx = dirX / len
  const nz = dirZ / len

  setCarrier(null)
  runtime.captureCooldownUntil = performance.now() + BALL.captureCooldown
  runtime.tackleImmuneUntil = performance.now() + TACKLE.immunityMs
  runtime.lastShooter = null

  ball.setLinvel(
    { x: nx * power + randRange(-3, 3), y: power * 0.55, z: nz * power + randRange(-3, 3) },
    true,
  )
  ball.setAngvel({ x: randRange(-12, 12), y: randRange(-12, 12), z: randRange(-12, 12) }, true)

  if (carrier) {
    carrier.stunnedUntil = performance.now() + TACKLE.stunMs
    const p = carrier.body?.translation()
    if (p) spawnBurst(p.x, p.y, p.z, '#ffb020', 0.8)
  }
}

/**
 * Fires an EMP shockwave from an entity: every rival rig inside the radius is
 * blasted outward and stunned, and a carried ball is stripped.
 *
 * Returns the number of vehicles caught in the blast.
 */
export function triggerEMP(source: Entity): number {
  const body = source.body
  if (!body) return 0

  const origin = body.translation()
  spawnShockwave(origin.x, origin.y, origin.z)
  addShake(0.55)

  let hits = 0
  runtime.entities.forEach((other) => {
    if (other.id === source.id || !other.body) return
    if (other.team === source.team) return

    const p = other.body.translation()
    const dx = p.x - origin.x
    const dz = p.z - origin.z
    const distance = Math.hypot(dx, dz)
    if (distance > EMP.radius) return

    hits++
    const falloff = 1 - distance / EMP.radius
    const len = distance || 1
    const push = EMP.impulse * falloff * other.body.mass()
    other.body.applyImpulse(
      { x: (dx / len) * push, y: push * 0.35, z: (dz / len) * push },
      true,
    )
    other.stunnedUntil = performance.now() + EMP.stunMs * clamp(falloff + 0.4, 0, 1)
    spawnBurst(p.x, p.y, p.z, '#8b5cff', 0.6)

    if (runtime.carrier === other.id) {
      fumbleBall(dx, dz, TACKLE.fumbleImpulse * 0.9)
    }
  })

  return hits
}
