/**
 * Shared player input.
 *
 * A module singleton rather than React state, for two reasons: the physics loop
 * reads it every frame and must not re-render anything, and two very different
 * sources write to it — the keyboard handler and the on-screen touch pad. Both
 * feed the same struct so the vehicle controller never has to know which one
 * the player is using.
 */
export interface PlayerInput {
  /* Digital, from the keyboard. */
  forward: boolean
  back: boolean
  left: boolean
  right: boolean
  boost: boolean
  jump: boolean
  handbrake: boolean

  /* Analog, from the touch stick. 0 means "not supplying a value". */
  throttleAxis: number
  steerAxis: number

  /* Edge-triggered; cleared once the simulation consumes them. */
  shootPressed: boolean
  empPressed: boolean
  jumpPressed: boolean

  /** Set the first time any input arrives, so the UI can stop nagging. */
  everReceived: boolean
}

export const playerInput: PlayerInput = {
  forward: false,
  back: false,
  left: false,
  right: false,
  boost: false,
  jump: false,
  handbrake: false,
  throttleAxis: 0,
  steerAxis: 0,
  shootPressed: false,
  empPressed: false,
  jumpPressed: false,
  everReceived: false,
}

/** Drops every held control. Used on blur so a rig can't run away unattended. */
export function releaseAll() {
  playerInput.forward = false
  playerInput.back = false
  playerInput.left = false
  playerInput.right = false
  playerInput.boost = false
  playerInput.jump = false
  playerInput.handbrake = false
  playerInput.throttleAxis = 0
  playerInput.steerAxis = 0
}

/** Combined throttle: the analog stick wins when it is being used. */
export const resolveThrottle = () =>
  playerInput.throttleAxis !== 0
    ? playerInput.throttleAxis
    : (playerInput.forward ? 1 : 0) + (playerInput.back ? -1 : 0)

/** Combined steering, same precedence. Positive turns left. */
export const resolveSteer = () =>
  playerInput.steerAxis !== 0
    ? playerInput.steerAxis
    : (playerInput.left ? 1 : 0) + (playerInput.right ? -1 : 0)
