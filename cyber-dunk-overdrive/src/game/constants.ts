/**
 * CYBER DUNK: OVERDRIVE — arena geometry + gameplay tuning.
 *
 * Every magic number the simulation depends on lives here so the arena, the
 * vehicles and the scoring volumes can never drift out of sync with each other.
 * The arena's long axis is Z; +Z is the player's attacking end.
 */

export const GRAVITY: [number, number, number] = [0, -24, 0]

export const ARENA = {
  halfX: 34,
  halfZ: 58,
  wallHeight: 11,
  cornerRadius: 13,
  /** Segments used to approximate each curved corner with box colliders. */
  cornerSegments: 6,
} as const

export const RAMP = {
  /** Slope angle in radians. Tuned so a boosted launch peaks at hoop height. */
  angle: (24 * Math.PI) / 180,
  length: 16,
  width: 11,
  thickness: 1.2,
  centerZ: 34,
} as const

/** Derived: keeps the ramp's low edge flush with the floor at y = 0. */
const rampHalfRise = (RAMP.length / 2) * Math.sin(RAMP.angle)
const rampSurfaceOffset = (RAMP.thickness / 2) * Math.cos(RAMP.angle)
export const RAMP_CENTER_Y = rampHalfRise - rampSurfaceOffset
export const RAMP_TOP_Z = RAMP.centerZ + (RAMP.length / 2) * Math.cos(RAMP.angle)
export const RAMP_TOP_Y = RAMP_CENTER_Y + rampHalfRise + rampSurfaceOffset

/**
 * Back slope of the launch structure.
 *
 * Without it the ramp is a sheer wall from behind, and anything that lands in
 * the pocket between the crest and the end wall — which is exactly where a
 * dunk attempt comes down — is trapped there for the rest of the match. The
 * slope turns the ramp into a ridge that can be crossed from either side.
 */
export const BACK_SLOPE = {
  /**
   * Matches the front face, making the launch structure a symmetric ridge that
   * is equally drivable from either side. The arena's end gap is sized so this
   * slope still reaches the floor with room to spare before the barrier.
   */
  angle: RAMP.angle,
} as const

export const BACK_SLOPE_LENGTH = RAMP_TOP_Y / Math.sin(BACK_SLOPE.angle)
export const BACK_SLOPE_CENTER_Y =
  RAMP_TOP_Y / 2 - (RAMP.thickness / 2) * Math.cos(BACK_SLOPE.angle)
export const BACK_SLOPE_CENTER_Z =
  RAMP_TOP_Z + (BACK_SLOPE_LENGTH / 2) * Math.cos(BACK_SLOPE.angle)

export const HOOP = {
  z: 46.5,
  /**
   * Ring height. Tuned against the ramp: a rig leaves the crest with its body
   * centre at RAMP_TOP_Y + collider radius and is still climbing when it
   * reaches the hoop, so this sits just high enough that the rising arc
   * threads the ring anywhere from ~24 m/s up to full boost. Lower it and
   * every launch clears the ring before it gets there.
   */
  y: 9.35,
  /** Inner radius of the scoring ring — generous, this is an arcade game. */
  ringRadius: 2.2,
  tubeRadius: 0.28,
  /** Radius inside which a loose ball gets magnetically nudged toward centre. */
  magnetRadius: 6,
  magnetStrength: 26,
} as const

export const BALL = {
  radius: 0.6,
  restitution: 0.8,
  friction: 0.4,
  /**
   * Zero, deliberately. Shots are aimed with an exact ballistic solve, and any
   * linear damping bleeds velocity the solve doesn't model — enough to drop
   * every long-range attempt a metre or two short of the ring.
   */
  linearDamping: 0,
  /** Distance at which a vehicle magnet-captures a loose ball. */
  captureRadius: 2.5,
  /** Where the ball locks relative to the carrier (forward, up). */
  holdForward: 2,
  holdUp: 0.55,
  /** ms after a shot/fumble during which the ball cannot be re-captured. */
  captureCooldown: 650,
  shootHorizontalSpeed: 26,
} as const

export const VEHICLE = {
  colliderRadius: 0.95,
  /** Near-zero: longitudinal drag and lateral grip are modelled in code, so
   *  contact friction would just fight the controller (badly, at low FPS). */
  colliderFriction: 0.02,
  /** Largest step the controller will integrate. Generous, because it sets
   *  velocity rather than accumulating force and clamps the result anyway;
   *  clamping harder would make rigs accelerate in slow motion on weak GPUs. */
  maxStep: 0.25,
  accel: 34,
  boostAccel: 66,
  maxSpeed: 27,
  boostMaxSpeed: 40,
  reverseAccel: 20,
  maxReverseSpeed: 12,
  brakeStrength: 46,
  turnRate: 2.2,
  /** Minimum share of turn rate available while under power at a standstill. */
  pivotAuthority: 0.35,
  /**
   * Share of turn rate still available at top speed. A rig that keeps full
   * authority flat out spins on the spot at 40 m/s, which is what made this
   * so hard to drive — you could not hold a line.
   */
  highSpeedTurnScale: 0.5,
  driftTurnMultiplier: 1.55,
  /** Lateral velocity decay rate (higher = more grip, less slide). */
  grip: 11,
  driftGrip: 2.2,
  /** How fast the steering input itself moves, for smoother turn-in. */
  steerResponse: 9,

  /* --- Handbrake / powerslide -------------------------------------------
   * The default is deliberately planted so the rig is easy to place. All of
   * the sliding lives behind the handbrake, so a drift is something you ask
   * for rather than something that happens to you at speed. */
  /** Lateral grip while the handbrake is down — near zero, so it truly slides. */
  handbrakeGrip: 0.7,
  /** Forward scrub from locking the wheels. */
  handbrakeDrag: 1.5,
  /** Extra steering authority mid-slide, so a slide can be held and corrected. */
  handbrakeTurn: 1.85,
  /** Turn authority at a standstill with the handbrake down. High enough to
   *  spin the rig on the spot for donuts. */
  handbrakePivot: 1,
  /** How hard the tail steps out when you flick the handbrake into a turn. */
  tailKick: 2.4,
  /** Slip angle (radians) past which the rig counts as properly sideways. */
  slipThreshold: 0.28,

  /* --- Burnout ----------------------------------------------------------- */
  /** Throttle and brake together below this speed spins the wheels in place. */
  burnoutMaxSpeed: 5,
  /** How hard the brakes hold the rig while the drive spins against them. */
  burnoutHold: 7,
  jumpImpulse: 15,
  airControl: 0.32,
  /** Ray length + threshold used for the grounded check. */
  groundRayLength: 2,
  groundThreshold: 1.18,
} as const

export const BOOST = {
  max: 100,
  drainPerSecond: 34,
  rechargePerSecond: 9,
  padRefill: 55,
  padRadius: 3.2,
  /** ms before a collected pad respawns. */
  padCooldown: 5000,
} as const

export const EMP = {
  radius: 12,
  cooldownMs: 8000,
  impulse: 46,
  stunMs: 1200,
} as const

export const TACKLE = {
  radius: 2.8,
  /** Minimum closing speed (m/s) required to force a fumble. */
  minClosingSpeed: 14,
  fumbleImpulse: 17,
  stunMs: 1000,
  /** ms of immunity after a fumble so a scrum can't chain-trigger. */
  immunityMs: 900,
} as const

export const MATCH = {
  durationSeconds: 90,
  countdownSeconds: 3,
  pointsLongRange: 3,
  pointsDunk: 6,
  /** Minimum distance from the hoop for a shot to count as "long range". */
  longRangeDistance: 12,
  /**
   * Shot clock. A scrum in a corner can otherwise gridlock permanently: every
   * rig is too slow to force a tackle and nobody can shove their way out. The
   * ball popping loose guarantees the deadlock always resolves.
   */
  possessionSeconds: 10,
} as const

export const TEAM = {
  player: {
    id: 'player' as const,
    name: 'PLAYER NATION',
    color: '#22e4ff',
    accent: '#8b5cff',
    /** Attacking end: this team scores in the +Z hoop. */
    attackZ: 1,
  },
  rival: {
    id: 'rival' as const,
    name: 'RIVAL CYBORGS',
    color: '#ff2fd0',
    accent: '#ffb020',
    attackZ: -1,
  },
} as const

export type TeamId = 'player' | 'rival'

/** Hoop world position for the hoop a given team attacks. */
export function hoopPositionFor(team: TeamId): [number, number, number] {
  return [0, HOOP.y, HOOP.z * TEAM[team].attackZ]
}

/** Ramp entry point (low edge, arena side) leading to a team's hoop. */
export function rampEntryFor(team: TeamId): [number, number, number] {
  const sign = TEAM[team].attackZ
  return [0, 0, sign * (RAMP.centerZ - (RAMP.length / 2) * Math.cos(RAMP.angle))]
}

export const BOOST_PADS: Array<[number, number]> = [
  [0, 0],
  [-20, 14],
  [20, 14],
  [-20, -14],
  [20, -14],
  [0, 26],
  [0, -26],
  [-26, 0],
  [26, 0],
]
