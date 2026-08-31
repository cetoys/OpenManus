import * as THREE from 'three'

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Wraps an angle into (-PI, PI]. */
export function wrapAngle(a: number): number {
  let x = a
  while (x > Math.PI) x -= Math.PI * 2
  while (x < -Math.PI) x += Math.PI * 2
  return x
}

/** Extracts the Y-axis (yaw) rotation from a quaternion. */
const _euler = new THREE.Euler()
const _quat = new THREE.Quaternion()
export function yawFromQuaternion(q: { x: number; y: number; z: number; w: number }): number {
  _quat.set(q.x, q.y, q.z, q.w)
  _euler.setFromQuaternion(_quat, 'YXZ')
  return _euler.y
}

/** Unit forward vector for a given yaw. Matches three.js: yaw 0 faces +Z. */
export function forwardFromYaw(yaw: number): [number, number] {
  return [Math.sin(yaw), Math.cos(yaw)]
}

/** Unit right vector for a given yaw. */
export function rightFromYaw(yaw: number): [number, number] {
  return [Math.cos(yaw), -Math.sin(yaw)]
}

/** Frame-rate independent exponential decay toward zero. */
export const decay = (value: number, rate: number, dt: number) => value * Math.exp(-rate * dt)

/** Frame-rate independent lerp toward a target. */
export const damp = (current: number, target: number, rate: number, dt: number) =>
  target + (current - target) * Math.exp(-rate * dt)

export const dist2D = (ax: number, az: number, bx: number, bz: number) =>
  Math.hypot(ax - bx, az - bz)

export const randRange = (min: number, max: number) => min + Math.random() * (max - min)

/**
 * Closest distance between two points that each move linearly over one frame.
 *
 * Proximity tests sampled once per frame miss fast approaches entirely: at
 * 30 FPS a boosting rig covers well over a metre between samples and can skip
 * straight through a 2.5m capture window. Sweeping the whole frame's motion
 * makes capture and tackle detection frame-rate independent.
 */
export function closestApproach(
  aPrev: readonly number[],
  aNow: readonly number[],
  bPrev: readonly number[],
  bNow: readonly number[],
): number {
  const dx0 = aPrev[0] - bPrev[0]
  const dy0 = aPrev[1] - bPrev[1]
  const dz0 = aPrev[2] - bPrev[2]
  const rx = aNow[0] - bNow[0] - dx0
  const ry = aNow[1] - bNow[1] - dy0
  const rz = aNow[2] - bNow[2] - dz0

  const rr = rx * rx + ry * ry + rz * rz
  const s = rr > 1e-9 ? clamp(-(dx0 * rx + dy0 * ry + dz0 * rz) / rr, 0, 1) : 0
  return Math.hypot(dx0 + rx * s, dy0 + ry * s, dz0 + rz * s)
}
