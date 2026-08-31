/**
 * Shared arcade vehicle model, used by both the player and the bots.
 *
 * The rigid bodies are spheres with rotation locked to yaw only. That keeps the
 * simulation stable — a sphere rolls over ramp lips and wall seams instead of
 * catching an edge, and locked pitch/roll means a vehicle can never flip or
 * wedge itself under the arena. Body roll and pitch are faked on the mesh.
 */
import type { RapierRigidBody, useRapier } from '@react-three/rapier'
import { VEHICLE } from './constants'
import { clamp, forwardFromYaw, rightFromYaw, yawFromQuaternion } from './math'

/** The `{ world, rapier }` pair handed out by `useRapier()`. */
export type RapierContext = ReturnType<typeof useRapier>

export interface VehicleInput {
  /** -1 (reverse/brake) .. 1 (thrust) */
  throttle: number
  /** -1 (right) .. 1 (left) — positive increases yaw. */
  steer: number
  boost: boolean
  jump: boolean
  drift: boolean
  /** Handbrake: breaks lateral traction for a deliberate powerslide. */
  handbrake: boolean
  /** Throttle and brake together at a standstill — spin the wheels in place. */
  burnout: boolean
}

export const neutralInput = (): VehicleInput => ({
  throttle: 0,
  steer: 0,
  boost: false,
  jump: false,
  drift: false,
  handbrake: false,
  burnout: false,
})

export interface VehicleFrame {
  yaw: number
  speed: number
  grounded: boolean
  boosting: boolean
  /** Signed angle between travel and heading. Large means sideways. */
  slip: number
  /** True while the rig is properly sideways and the tyres are scrubbing. */
  sliding: boolean
  /** True while the wheels are spinning against held brakes. */
  burningOut: boolean
}

/**
 * Casts a short ray straight down to decide whether the vehicle has traction.
 * The vehicle's own body is excluded so the ray doesn't immediately hit itself.
 */
export function isGrounded(ctx: RapierContext, body: RapierRigidBody): boolean {
  const p = body.translation()
  const ray = new ctx.rapier.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 })
  const hit = ctx.world.castRay(
    ray,
    VEHICLE.groundRayLength,
    true,
    undefined,
    undefined,
    undefined,
    body,
  )
  return hit ? hit.timeOfImpact <= VEHICLE.groundThreshold : false
}

/**
 * Applies one frame of arcade driving to a rigid body.
 * Returns the derived frame state so callers can drive VFX and the HUD.
 */
export function stepVehicle(
  body: RapierRigidBody,
  input: VehicleInput,
  dt: number,
  grounded: boolean,
  opts: { boostAvailable: boolean; stunned: boolean } = { boostAvailable: false, stunned: false },
): VehicleFrame {
  const rot = body.rotation()
  const yaw = yawFromQuaternion(rot)
  const [fx, fz] = forwardFromYaw(yaw)
  const [rx, rz] = rightFromYaw(yaw)

  const v = body.linvel()
  let forwardSpeed = v.x * fx + v.z * fz
  let lateralSpeed = v.x * rx + v.z * rz

  const boosting = opts.boostAvailable && input.boost && input.throttle > 0 && !opts.stunned

  if (opts.stunned) {
    // A stunned android freewheels: no drive, no steering, heavy drag.
    forwardSpeed *= Math.exp(-2.2 * dt)
    lateralSpeed *= Math.exp(-2.2 * dt)
    body.setLinvel({ x: fx * forwardSpeed + rx * lateralSpeed, y: v.y, z: fz * forwardSpeed + rz * lateralSpeed }, true)
    body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    return {
      yaw,
      speed: Math.abs(forwardSpeed),
      grounded,
      boosting: false,
      slip: 0,
      sliding: false,
      burningOut: false,
    }
  }

  const handbrake = input.handbrake && grounded

  // --- Burnout ------------------------------------------------------------
  // Drive against held brakes: the rig stays put, the wheels spin, and the
  // moment the brake comes off all that torque goes into the launch.
  const burningOut = input.burnout && grounded && Math.abs(forwardSpeed) < VEHICLE.burnoutMaxSpeed
  if (burningOut) {
    forwardSpeed *= Math.exp(-VEHICLE.burnoutHold * dt)
  }

  // --- Longitudinal -------------------------------------------------------
  const authority = grounded ? 1 : VEHICLE.airControl
  let accel = 0
  if (!burningOut) {
    if (input.throttle > 0) {
      accel = (boosting ? VEHICLE.boostAccel : VEHICLE.accel) * input.throttle
    } else if (input.throttle < 0) {
      // Below walking pace S becomes reverse; above it, it's the brake.
      accel = forwardSpeed > 0.5 ? -VEHICLE.brakeStrength : VEHICLE.reverseAccel * input.throttle
    }
  }

  forwardSpeed += accel * authority * dt

  if (handbrake) {
    // Locking the wheels scrubs speed, and flicking it into a turn steps the
    // tail out rather than merely letting grip decay. `right` points to the
    // rig's left, so a left-hand flick pushes lateral velocity negative.
    forwardSpeed *= Math.exp(-VEHICLE.handbrakeDrag * dt)
    lateralSpeed -= input.steer * Math.abs(forwardSpeed) * VEHICLE.tailKick * dt
  }

  const topSpeed = boosting ? VEHICLE.boostMaxSpeed : VEHICLE.maxSpeed
  forwardSpeed = clamp(forwardSpeed, -VEHICLE.maxReverseSpeed, topSpeed)
  if (input.throttle === 0) forwardSpeed *= Math.exp(-1.1 * dt)

  // --- Lateral grip / drift ----------------------------------------------
  const baseGrip = handbrake
    ? VEHICLE.handbrakeGrip
    : input.drift
      ? VEHICLE.driftGrip
      : VEHICLE.grip
  const gripRate = baseGrip * (grounded ? 1 : 0.15)
  lateralSpeed *= Math.exp(-gripRate * dt)

  body.setLinvel(
    { x: fx * forwardSpeed + rx * lateralSpeed, y: v.y, z: fz * forwardSpeed + rz * lateralSpeed },
    true,
  )

  // --- Steering -----------------------------------------------------------
  // Authority ramps in with speed so a parked vehicle can't pirouette — but
  // never to zero while under power, or a rig nosed into a wall would have no
  // way to turn itself off it and would grind there forever.
  // The handbrake also unlocks near-full authority at a standstill, which is
  // what lets the rig spin on the spot for donuts.
  const pivotFloor = handbrake
    ? VEHICLE.handbrakePivot
    : input.throttle !== 0
      ? VEHICLE.pivotAuthority
      : 0
  const rampIn = Math.max(pivotFloor, clamp(Math.abs(forwardSpeed) / 6, 0, 1))
  // Authority also tapers off as speed climbs, the way a real vehicle's does.
  // Without this the rig turned as hard at 40 m/s as at 10 and was impossible
  // to hold straight.
  const fast = clamp(Math.abs(forwardSpeed) / VEHICLE.boostMaxSpeed, 0, 1)
  const speedFactor = rampIn * (1 - (1 - VEHICLE.highSpeedTurnScale) * fast)
  const reversing = forwardSpeed < -0.5 ? -1 : 1
  const turn =
    input.steer *
    VEHICLE.turnRate *
    speedFactor *
    reversing *
    (handbrake ? VEHICLE.handbrakeTurn : input.drift ? VEHICLE.driftTurnMultiplier : 1) *
    authority
  body.setAngvel({ x: 0, y: turn, z: 0 }, true)

  // --- Jump ---------------------------------------------------------------
  if (input.jump && grounded) {
    body.applyImpulse({ x: 0, y: VEHICLE.jumpImpulse * body.mass(), z: 0 }, true)
  }

  const slip = Math.atan2(lateralSpeed, Math.max(Math.abs(forwardSpeed), 0.001))
  return {
    yaw,
    speed: Math.abs(forwardSpeed),
    grounded,
    boosting,
    slip,
    sliding:
      grounded &&
      Math.abs(slip) > VEHICLE.slipThreshold &&
      Math.hypot(forwardSpeed, lateralSpeed) > 5,
    burningOut,
  }
}
