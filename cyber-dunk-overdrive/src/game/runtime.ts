/**
 * Mutable per-frame simulation state.
 *
 * Anything that changes every frame (positions, possession, boost) lives here
 * rather than in the zustand store: routing 60Hz data through React would
 * re-render the whole HUD on every tick. The store holds only the
 * low-frequency, presentational state (score, clock, feed).
 */
import type { RapierRigidBody } from '@react-three/rapier'
import type { TeamId } from './constants'

export type AIState = 'SEEK_BALL' | 'ATTACK_CARRIER' | 'SCORE'

export interface Entity {
  id: string
  label: string
  team: TeamId
  isPlayer: boolean
  body: RapierRigidBody | null
  /** Timestamp (ms) until which this entity is stunned and cannot be driven. */
  stunnedUntil: number
  /** Current AI state, surfaced for debugging + nameplate colouring. */
  aiState: AIState
  /** Boost gauge, 0..100. Only meaningful for entities that use boost. */
  boost: number
  /** Set for one frame when the entity's thruster is firing (drives VFX). */
  thrust: number
  /** Previous frame's world position, used for hoop plane-crossing tests. */
  prevPos: [number, number, number]
  /** Signed slip angle, and whether the tyres are currently scrubbing. */
  slip: number
  sliding: boolean
  burningOut: boolean
  grounded: boolean
}

export interface Burst {
  x: number
  y: number
  z: number
  color: string
  power: number
  /** Consumed by the particle system; set to true once spawned. */
  spawned: boolean
}

export interface ShockwaveEvent {
  x: number
  y: number
  z: number
  startedAt: number
}

export interface Runtime {
  entities: Map<string, Entity>
  /** Entity id currently holding the ball, or null when the ball is loose. */
  carrier: string | null
  /** Timestamp (ms) at which the current possession began. */
  carrierSince: number
  ballBody: RapierRigidBody | null
  ballPos: [number, number, number]
  prevBallPos: [number, number, number]
  /** Timestamp (ms) before which the ball cannot be captured. */
  captureCooldownUntil: number
  /** Timestamp (ms) before which the carrier cannot be tackled. */
  tackleImmuneUntil: number
  empReadyAt: number
  /** Who last released the ball, and from how far, for score attribution. */
  lastShooter: string | null
  lastShotDistance: number
  /** Debounce so one pass through a ring can't register twice. */
  scoreLockUntil: number
  /** Decaying screen-shake magnitude, consumed by the camera rig. */
  shake: number
  bursts: Burst[]
  shockwaves: ShockwaveEvent[]
  /** Per-pad respawn timestamps, keyed by pad index. */
  padReadyAt: number[]
  /** Set by the player controller so the HUD can show live speed. */
  playerSpeed: number
  /** True while the match is actually simulating. */
  running: boolean
}

export const runtime: Runtime = {
  entities: new Map(),
  carrier: null,
  carrierSince: 0,
  ballBody: null,
  ballPos: [0, 1.5, 0],
  prevBallPos: [0, 1.5, 0],
  captureCooldownUntil: 0,
  tackleImmuneUntil: 0,
  empReadyAt: 0,
  lastShooter: null,
  lastShotDistance: 0,
  scoreLockUntil: 0,
  shake: 0,
  bursts: [],
  shockwaves: [],
  padReadyAt: [],
  playerSpeed: 0,
  running: false,
}

export function registerEntity(
  entity: Omit<
    Entity,
    | 'stunnedUntil'
    | 'aiState'
    | 'boost'
    | 'thrust'
    | 'prevPos'
    | 'slip'
    | 'sliding'
    | 'burningOut'
    | 'grounded'
  >,
) {
  const existing = runtime.entities.get(entity.id)
  runtime.entities.set(entity.id, {
    stunnedUntil: 0,
    aiState: 'SEEK_BALL',
    boost: 100,
    thrust: 0,
    prevPos: [0, 0, 0],
    slip: 0,
    sliding: false,
    burningOut: false,
    grounded: true,
    ...existing,
    ...entity,
  })
  const registered = runtime.entities.get(entity.id)!
  // Seed the motion history from the live body, otherwise the first swept test
  // would span from the world origin to the spawn point.
  const t = entity.body?.translation()
  if (t) registered.prevPos = [t.x, t.y, t.z]
  return registered
}

export function unregisterEntity(id: string) {
  runtime.entities.delete(id)
  if (runtime.carrier === id) runtime.carrier = null
}

/**
 * The only supported way to change possession — it keeps the shot clock in
 * step. Assigning `runtime.carrier` directly would leave `carrierSince` stale
 * and hand the new carrier someone else's expired clock.
 */
export function setCarrier(id: string | null) {
  runtime.carrier = id
  runtime.carrierSince = performance.now()
}

export const getEntity = (id: string | null) => (id ? (runtime.entities.get(id) ?? null) : null)

export const isStunned = (entity: Entity, now = performance.now()) => entity.stunnedUntil > now

export function addShake(amount: number) {
  runtime.shake = Math.min(2.4, runtime.shake + amount)
}

export function spawnBurst(x: number, y: number, z: number, color: string, power = 1) {
  runtime.bursts.push({ x, y, z, color, power, spawned: false })
  if (runtime.bursts.length > 12) runtime.bursts.shift()
}

export function spawnShockwave(x: number, y: number, z: number) {
  runtime.shockwaves.push({ x, y, z, startedAt: performance.now() })
  if (runtime.shockwaves.length > 6) runtime.shockwaves.shift()
}

/** Resets everything that must not survive across matches. */
export function resetRuntime() {
  runtime.carrier = null
  runtime.carrierSince = 0
  runtime.captureCooldownUntil = 0
  runtime.tackleImmuneUntil = 0
  runtime.empReadyAt = 0
  runtime.lastShooter = null
  runtime.lastShotDistance = 0
  runtime.scoreLockUntil = 0
  runtime.shake = 0
  runtime.bursts.length = 0
  runtime.shockwaves.length = 0
  runtime.padReadyAt = []
  runtime.playerSpeed = 0
  runtime.entities.forEach((e) => {
    e.stunnedUntil = 0
    e.boost = 100
    e.thrust = 0
    e.aiState = 'SEEK_BALL'
    e.prevPos = [0, 0, 0]
    e.slip = 0
    e.sliding = false
    e.burningOut = false
  })
}
