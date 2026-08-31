import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BallCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { ARENA, BOOST, BOOST_PADS, EMP, MATCH, TEAM, VEHICLE } from '@/game/constants'
import { clamp, damp, forwardFromYaw, rightFromYaw } from '@/game/math'
import { registerEntity, runtime, unregisterEntity, type Entity } from '@/game/runtime'
import { shootBall, triggerEMP } from '@/game/actions'
import { isGrounded, neutralInput, stepVehicle, type VehicleInput } from '@/game/vehicle'
import { useGameStore } from '@/store/gameStore'
import { useKeyboard } from '@/hooks/useKeyboard'
import { playerInput, resolveSteer, resolveThrottle } from '@/game/input'
import { useSpawnReset } from '@/hooks/useSpawnReset'
import { VehicleModel } from './VehicleModel'

const PLAYER_ID = 'player'
const SPAWN: [number, number, number] = [0, 1.4, -14]

/**
 * The player's android rig.
 *
 * Physics is a single locked-rotation sphere driven by `stepVehicle`; the
 * visible chassis is a child group that fakes body roll and pitch so the
 * handling reads as a car without any of a car's instability.
 */
export function PlayerVehicle() {
  const bodyRef = useRef<RapierRigidBody>(null)
  const chassisRef = useRef<THREE.Group>(null)
  const thrustRef = useRef(0)
  const stunnedRef = useRef(false)
  const leanRef = useRef(0)
  const inputRef = useRef<VehicleInput>(neutralInput())
  /**
   * Jump buffer. A press made just before touchdown would otherwise be eaten:
   * the rig isn't grounded on the frame it's read, and the press is gone by
   * the next one. Holding it briefly makes ramp hops land reliably.
   */
  const jumpBufferedUntil = useRef(0)

  useKeyboard()
  const rapier = useRapier()
  useSpawnReset(bodyRef, SPAWN, 0)

  // Registration happens in the effect (not in render) so a StrictMode
  // remount re-inserts the rig after its own cleanup has removed it.
  const entityRef = useRef<Entity | null>(null)
  useEffect(() => {
    entityRef.current = registerEntity({
      id: PLAYER_ID,
      label: 'PLAYER 1',
      team: 'player',
      isPlayer: true,
      body: bodyRef.current,
    })
    return () => {
      entityRef.current = null
      unregisterEntity(PLAYER_ID)
    }
  }, [])

  useFrame((_, rawDelta) => {
    const body = bodyRef.current
    const entity = entityRef.current
    if (!body || !entity) return
    entity.body = body

    const delta = Math.min(rawDelta, VEHICLE.maxStep)
    const now = performance.now()
    const store = useGameStore.getState()
    const c = playerInput
    const active = runtime.running

    const stunned = entity.stunnedUntil > now
    stunnedRef.current = stunned

    // --- Assemble this frame's input -------------------------------------
    const input = inputRef.current
    // Analog when the touch stick is in use, digital from the keyboard otherwise.
    input.throttle = active && !stunned ? resolveThrottle() : 0
    const steerTarget = active && !stunned ? resolveSteer() : 0
    input.steer = damp(input.steer, steerTarget, VEHICLE.steerResponse, delta)
    if (c.jumpPressed) {
      c.jumpPressed = false
      jumpBufferedUntil.current = now + 180
    }
    input.boost = active && !stunned && c.boost && entity.boost > 1
    // Drift is deliberate: hold the brake while steering. It used to engage
    // itself above 18 m/s, so the rig was permanently sliding at speed and the
    // player never got a planted, predictable turn.
    input.drift = active && !stunned && Math.abs(input.steer) > 0.35 && c.back
    input.handbrake = active && !stunned && c.handbrake
    // Throttle and brake together, from the keys themselves — the combined
    // throttle cancels to zero when both are held, so it can't detect this.
    input.burnout = active && !stunned && c.forward && c.back

    const grounded = isGrounded(rapier, body)
    input.jump = active && !stunned && (c.jump || now < jumpBufferedUntil.current)
    if (input.jump && grounded) jumpBufferedUntil.current = 0
    const frame = stepVehicle(body, input, delta, grounded, {
      boostAvailable: entity.boost > 1,
      stunned,
    })

    // --- Boost gauge ------------------------------------------------------
    if (frame.boosting) {
      entity.boost = clamp(entity.boost - BOOST.drainPerSecond * delta, 0, BOOST.max)
    } else if (active) {
      entity.boost = clamp(entity.boost + BOOST.rechargePerSecond * delta, 0, BOOST.max)
    }

    // --- Boost pads -------------------------------------------------------
    const p = body.translation()
    for (let i = 0; i < BOOST_PADS.length; i++) {
      if ((runtime.padReadyAt[i] ?? 0) > now) continue
      const pad = BOOST_PADS[i]
      if (Math.hypot(p.x - pad[0], p.z - pad[1]) < BOOST.padRadius) {
        entity.boost = clamp(entity.boost + BOOST.padRefill, 0, BOOST.max)
        runtime.padReadyAt[i] = now + BOOST.padCooldown
      }
    }

    // --- Discrete actions -------------------------------------------------
    if (c.shootPressed) {
      c.shootPressed = false
      if (active && !stunned && runtime.carrier === PLAYER_ID) {
        const distance = shootBall(PLAYER_ID, 0)
        if (distance !== null) {
          store.pushFeed(
            distance >= MATCH.longRangeDistance
              ? 'PLAYER 1 LETS IT FLY FROM DOWNTOWN'
              : 'PLAYER 1 FIRES AT THE RING',
            'info',
          )
        }
      }
    }

    if (c.empPressed) {
      c.empPressed = false
      if (active && !stunned && now >= runtime.empReadyAt) {
        const hits = triggerEMP(entity)
        runtime.empReadyAt = now + EMP.cooldownMs
        store.bumpStat('empsFired')
        store.pushFeed(
          hits > 0
            ? `EMP SHOCKWAVE — ${hits} CYBORG${hits > 1 ? 'S' : ''} SCRAMBLED`
            : 'EMP SHOCKWAVE DISCHARGED — NO CONTACT',
          'emp',
        )
      }
    }

    // --- Telemetry + safety net ------------------------------------------
    runtime.playerSpeed = frame.speed
    entity.slip = frame.slip
    entity.sliding = frame.sliding
    entity.burningOut = frame.burningOut
    entity.grounded = frame.grounded
    entity.thrust = damp(entity.thrust, input.throttle > 0 ? (frame.boosting ? 1 : 0.6) : 0, 12, delta)
    thrustRef.current = entity.thrust
    // Guarded so the store isn't written on every single frame.
    if (active && frame.speed > store.stats.topSpeed) store.recordTopSpeed(frame.speed)

    // If a rig ever escapes the shell (a bad launch, a physics hiccup), pull it back.
    const limitX = ARENA.halfX + 2
    const limitZ = ARENA.halfZ + 2
    if (Math.abs(p.x) > limitX || Math.abs(p.z) > limitZ || p.y < -4) {
      body.setTranslation(
        { x: clamp(p.x, -limitX + 4, limitX - 4), y: Math.max(p.y, 2), z: clamp(p.z, -limitZ + 4, limitZ - 4) },
        true,
      )
      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    }

    // --- Fake chassis roll / pitch ---------------------------------------
    if (chassisRef.current) {
      const v = body.linvel()
      const [fx, fz] = forwardFromYaw(frame.yaw)
      const [rx, rz] = rightFromYaw(frame.yaw)
      const lateral = v.x * rx + v.z * rz
      const forwardV = v.x * fx + v.z * fz
      chassisRef.current.rotation.z = damp(
        chassisRef.current.rotation.z,
        clamp(-lateral * 0.028, -0.34, 0.34),
        9,
        delta,
      )
      chassisRef.current.rotation.x = damp(
        chassisRef.current.rotation.x,
        clamp(-v.y * 0.02 + (input.throttle > 0 ? -0.03 : 0.02) * Math.min(forwardV, 20) * 0.1, -0.3, 0.3),
        7,
        delta,
      )
    }
  })

  return (
    <RigidBody
      ref={bodyRef}
      colliders={false}
      position={SPAWN}
      mass={1.6}
      enabledRotations={[false, true, false]}
      linearDamping={0.06}
      angularDamping={2}
      friction={VEHICLE.colliderFriction}
      restitution={0.12}
      ccd
      canSleep={false}
      name={PLAYER_ID}
    >
      <BallCollider args={[VEHICLE.colliderRadius]} friction={VEHICLE.colliderFriction} />
      <group ref={chassisRef}>
        <VehicleModel
          assetKey="playerVehicle"
          color={TEAM.player.color}
          accent={TEAM.player.accent}
          thrustRef={thrustRef}
          leanRef={leanRef}
          stunnedRef={stunnedRef}
        />
      </group>
    </RigidBody>
  )
}
