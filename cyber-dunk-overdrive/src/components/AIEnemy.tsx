import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BallCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import {
  ARENA,
  BOOST,
  BOOST_PADS,
  RAMP,
  RAMP_TOP_Y,
  RAMP_TOP_Z,
  TEAM,
  VEHICLE,
  hoopPositionFor,
  rampEntryFor,
  type TeamId,
} from '@/game/constants'
import { clamp, damp, rightFromYaw, wrapAngle, yawFromQuaternion } from '@/game/math'
import {
  getEntity,
  registerEntity,
  runtime,
  unregisterEntity,
  type AIState,
  type Entity,
} from '@/game/runtime'
import { shootBall } from '@/game/actions'
import { isGrounded, neutralInput, stepVehicle, type VehicleInput } from '@/game/vehicle'
import { useGameStore } from '@/store/gameStore'
import { useSpawnReset } from '@/hooks/useSpawnReset'
import { VehicleModel } from './VehicleModel'

export interface AIEnemyProps {
  id: string
  label: string
  team: TeamId
  spawn: [number, number, number]
  yaw: number
  /** 0..1 — scales aim accuracy, aggression and boost discipline. */
  skill?: number
}

/**
 * A bot competitor driven by a three-state machine:
 *
 *   SEEK_BALL      — chase the loose ball.
 *   ATTACK_CARRIER — an opponent has it; boost in and force a fumble.
 *   SCORE          — we have it; run the ramp and shoot the hoop.
 *
 * The bots share `stepVehicle` with the player, so they are bound by exactly
 * the same top speed, grip and boost budget the player is.
 */
export function AIEnemy({ id, label, team, spawn, yaw, skill = 0.7 }: AIEnemyProps) {
  const bodyRef = useRef<RapierRigidBody>(null)
  const chassisRef = useRef<THREE.Group>(null)
  const thrustRef = useRef(0)
  const stunnedRef = useRef(false)
  const leanRef = useRef(0)
  const inputRef = useRef<VehicleInput>(neutralInput())
  const nextShotAt = useRef(0)
  // Stuck recovery: bots steer straight at their target with no pathfinding,
  // so anything solid between them and the ball (a ramp flank, a wall, a
  // pile-up) would otherwise hold them there indefinitely.
  const stuck = useRef({ slowSince: 0, reverseUntil: 0, reverseDir: 1, attempts: 0 })

  const rapier = useRapier()
  useSpawnReset(bodyRef, spawn, yaw)

  const hoop = useMemo(() => hoopPositionFor(team), [team])
  const rampEntry = useMemo(() => rampEntryFor(team), [team])
  const attackSign = TEAM[team].attackZ

  // See PlayerVehicle: registering in an effect keeps the rig in the entity
  // map across StrictMode's mount/unmount/remount cycle.
  const entityRef = useRef<Entity | null>(null)
  useEffect(() => {
    entityRef.current = registerEntity({ id, label, team, isPlayer: false, body: bodyRef.current })
    return () => {
      entityRef.current = null
      unregisterEntity(id)
    }
  }, [id, label, team])

  useFrame((_, rawDelta) => {
    const body = bodyRef.current
    const entity = entityRef.current
    if (!body || !entity) return
    entity.body = body

    const delta = Math.min(rawDelta, VEHICLE.maxStep)
    const now = performance.now()
    const input = inputRef.current
    const stunned = entity.stunnedUntil > now
    stunnedRef.current = stunned

    const p = body.translation()
    const vel = body.linvel()
    const planarSpeed = Math.hypot(vel.x, vel.z)

    if (!runtime.running || stunned) {
      input.throttle = 0
      input.steer = 0
      input.boost = false
      input.jump = false
      input.drift = false
      stepVehicle(body, input, delta, isGrounded(rapier, body), {
        boostAvailable: false,
        stunned,
      })
      entity.thrust = damp(entity.thrust, 0, 10, delta)
      thrustRef.current = entity.thrust
      return
    }

    // --- Decide state -----------------------------------------------------
    const carrier = getEntity(runtime.carrier)
    let state: AIState
    if (runtime.carrier === id) state = 'SCORE'
    else if (carrier && carrier.team !== team) state = 'ATTACK_CARRIER'
    else state = 'SEEK_BALL'
    entity.aiState = state

    // --- Pick a target point ----------------------------------------------
    let targetX = runtime.ballPos[0]
    let targetZ = runtime.ballPos[2]
    let wantBoost = false
    let wantJump = false

    if (state === 'ATTACK_CARRIER' && carrier?.body) {
      const cp = carrier.body.translation()
      const cv = carrier.body.linvel()
      // Lead the target so the bot arrives where the carrier is going.
      targetX = cp.x + cv.x * 0.35
      targetZ = cp.z + cv.z * 0.35
      const range = Math.hypot(p.x - cp.x, p.z - cp.z)
      wantBoost = range < 26 && range > 3

      // A tackle needs closing speed. Sitting on top of the carrier at walking
      // pace just shoves — so back off and line up another charge instead.
      if (range < 5.5 && planarSpeed < 9 && now >= stuck.current.reverseUntil) {
        stuck.current.reverseUntil = now + 620
        stuck.current.reverseDir = Math.random() < 0.5 ? -1 : 1
      }
    } else if (state === 'SCORE') {
      const distanceToHoop = Math.hypot(p.x - hoop[0], p.z - hoop[2])
      const onRampApproach = attackSign > 0 ? p.z > rampEntry[2] - 6 : p.z < rampEntry[2] + 6

      if (!onRampApproach) {
        // Line up with the ramp mouth before committing.
        targetX = rampEntry[0]
        targetZ = rampEntry[2]
        wantBoost = distanceToHoop > 34
      } else {
        targetX = hoop[0]
        targetZ = hoop[2]
        wantBoost = true
        // Hop off the crest to convert ramp speed into a dunk trajectory.
        const pastCrest = attackSign > 0 ? p.z > RAMP_TOP_Z - 2.5 : p.z < -RAMP_TOP_Z + 2.5
        wantJump = pastCrest && p.y < RAMP_TOP_Y + 1.5
      }

      // Shoot rather than drive if the lane is long or the bot is airborne short.
      const shootRange = 10 + skill * 14
      if (now >= nextShotAt.current && distanceToHoop < shootRange && distanceToHoop > 4) {
        const spread = (1 - skill) * 3.4
        const taken = shootBall(id, spread)
        if (taken !== null) {
          nextShotAt.current = now + 1200
          useGameStore.getState().pushFeed(`${label} PULLS UP FOR THE SHOT`, 'info')
        }
      }
    } else {
      wantBoost = Math.hypot(p.x - targetX, p.z - targetZ) > 24
    }

    // The launch structure spans the middle of each end. A bot that lands
    // behind it and steers straight at the ball just grinds into its flank,
    // so route around the side first.
    const beyondCrest = Math.abs(p.z) > RAMP_TOP_Z - 2
    const headingInward = Math.abs(targetZ) < Math.abs(p.z)
    if (beyondCrest && headingInward && Math.abs(p.x) < RAMP.width / 2 + 3) {
      targetX = Math.sign(p.x || 1) * (RAMP.width / 2 + 9)
      targetZ = p.z
    }

    // --- Convert the target into steering ---------------------------------
    const dx = targetX - p.x
    const dz = targetZ - p.z
    const desiredYaw = Math.atan2(dx, dz)
    const yawError = wrapAngle(desiredYaw - yawFromQuaternion(body.rotation()))

    input.steer = clamp(yawError * 2.2, -1, 1)
    // Ease off the throttle through hard corrections so the bot doesn't
    // endlessly orbit its target.
    const sharpness = Math.abs(yawError)
    input.throttle = sharpness > 2.3 ? -0.6 : sharpness > 1.2 ? 0.45 : 1
    input.drift = sharpness > 0.8 && runtime.running
    input.handbrake = sharpness > 1.5 && planarSpeed > 16
    input.boost = wantBoost && sharpness < 0.6 && entity.boost > 12 && skill > 0.35
    input.jump = wantJump

    // --- Stuck detection / recovery ---------------------------------------
    if (now < stuck.current.reverseUntil) {
      input.throttle = -1
      input.steer = stuck.current.reverseDir
      input.boost = false
      input.jump = false
      input.drift = false
    } else if (Math.abs(input.throttle) > 0.3 && planarSpeed < 2.5) {
      if (stuck.current.slowSince === 0) {
        stuck.current.slowSince = now
      } else if (now - stuck.current.slowSince > 900) {
        stuck.current.slowSince = 0
        stuck.current.reverseUntil = now + 850
        stuck.current.reverseDir = Math.random() < 0.5 ? -1 : 1
        stuck.current.attempts++

        // Last resort after repeated failures: fire the emergency thruster to
        // hop up and inward. An impulse can't tunnel through geometry the way
        // a teleport could, and it reads as intentional.
        if (stuck.current.attempts >= 3) {
          const inward = Math.hypot(p.x, p.z) || 1
          const m = body.mass()
          body.applyImpulse(
            { x: (-p.x / inward) * 12 * m, y: 9 * m, z: (-p.z / inward) * 12 * m },
            true,
          )
          stuck.current.attempts = 0
        }
      }
    } else {
      stuck.current.slowSince = 0
      if (planarSpeed > 8) stuck.current.attempts = 0
    }

    const grounded = isGrounded(rapier, body)
    const frame = stepVehicle(body, input, delta, grounded, {
      boostAvailable: entity.boost > 1,
      stunned: false,
    })

    // --- Boost economy ----------------------------------------------------
    if (frame.boosting) {
      entity.boost = clamp(entity.boost - BOOST.drainPerSecond * delta, 0, BOOST.max)
    } else {
      entity.boost = clamp(entity.boost + BOOST.rechargePerSecond * delta, 0, BOOST.max)
    }
    for (let i = 0; i < BOOST_PADS.length; i++) {
      if ((runtime.padReadyAt[i] ?? 0) > now) continue
      const pad = BOOST_PADS[i]
      if (Math.hypot(p.x - pad[0], p.z - pad[1]) < BOOST.padRadius) {
        entity.boost = clamp(entity.boost + BOOST.padRefill, 0, BOOST.max)
        runtime.padReadyAt[i] = now + BOOST.padCooldown
      }
    }

    entity.slip = frame.slip
    entity.sliding = frame.sliding
    entity.burningOut = frame.burningOut
    entity.grounded = frame.grounded
    entity.thrust = damp(entity.thrust, input.throttle > 0 ? (frame.boosting ? 1 : 0.55) : 0, 12, delta)
    thrustRef.current = entity.thrust

    // --- Safety net -------------------------------------------------------
    const limitX = ARENA.halfX + 2
    const limitZ = ARENA.halfZ + 2
    if (Math.abs(p.x) > limitX || Math.abs(p.z) > limitZ || p.y < -4) {
      body.setTranslation(
        {
          x: clamp(p.x, -limitX + 4, limitX - 4),
          y: Math.max(p.y, 2),
          z: clamp(p.z, -limitZ + 4, limitZ - 4),
        },
        true,
      )
      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    }

    if (chassisRef.current) {
      const v = body.linvel()
      const [rx, rz] = rightFromYaw(frame.yaw)
      const lateral = v.x * rx + v.z * rz
      leanRef.current = clamp(lateral / 14, -1, 1)
      chassisRef.current.rotation.z = damp(
        chassisRef.current.rotation.z,
        clamp(-lateral * 0.028, -0.34, 0.34),
        9,
        delta,
      )
      chassisRef.current.rotation.x = damp(
        chassisRef.current.rotation.x,
        clamp(-v.y * 0.018, -0.28, 0.28),
        7,
        delta,
      )
    }
  })

  return (
    <RigidBody
      ref={bodyRef}
      colliders={false}
      position={spawn}
      rotation={[0, yaw, 0]}
      mass={1.6}
      enabledRotations={[false, true, false]}
      linearDamping={0.06}
      angularDamping={2}
      friction={VEHICLE.colliderFriction}
      restitution={0.12}
      ccd
      canSleep={false}
      name={id}
    >
      <BallCollider args={[VEHICLE.colliderRadius]} friction={VEHICLE.colliderFriction} />
      <group ref={chassisRef}>
        <VehicleModel
          assetKey={team === 'player' ? 'allyVehicle' : 'rivalVehicle'}
          color={TEAM[team].color}
          accent={TEAM[team].accent}
          thrustRef={thrustRef}
          leanRef={leanRef}
          stunnedRef={stunnedRef}
        />
      </group>
    </RigidBody>
  )
}
