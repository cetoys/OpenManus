import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { BallCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { BALL, HOOP, TEAM } from '@/game/constants'
import { forwardFromYaw, yawFromQuaternion } from '@/game/math'
import { getEntity, runtime, setCarrier } from '@/game/runtime'
import { ModelSlot } from './ModelSlot'

const _target = new THREE.Vector3()
const _carrierPos = new THREE.Vector3()
const _ballPos = new THREE.Vector3()
const _mid = new THREE.Vector3()

/**
 * The holographic game ball.
 *
 * Loose, it is an ordinary bouncy dynamic body. Captured, its transform is
 * driven directly each frame to a point in front of the carrier — cheaper and
 * far more predictable than a physics joint, and it means a fumble is just a
 * matter of handing the body back its velocity.
 */
export function Ball() {
  const bodyRef = useRef<RapierRigidBody>(null)
  const coreRef = useRef<THREE.Mesh>(null)
  const shellRef = useRef<THREE.Mesh>(null)
  const tetherRef = useRef<THREE.Mesh>(null)
  const lightRef = useRef<THREE.PointLight>(null)

  // Mirrored into React state only so the collider can switch to a sensor while
  // held — otherwise the held ball would shove opponents around like a battering ram.
  const [attached, setAttached] = useState(false)

  useEffect(() => {
    runtime.ballBody = bodyRef.current
    return () => {
      runtime.ballBody = null
    }
  }, [])

  useFrame((_, rawDelta) => {
    // Clamped: an unbounded step would let the hoop magnet apply a single
    // enormous impulse on a slow frame and fling the ball across the arena.
    // Loosening this to keep the assist strength constant below 30 FPS was
    // tried and measurably made outcomes worse, so the cap stays tight.
    const delta = Math.min(rawDelta, 1 / 30)
    const body = bodyRef.current
    if (!body) return
    runtime.ballBody = body

    const carrier = getEntity(runtime.carrier)
    const isHeld = Boolean(carrier?.body)
    if (isHeld !== attached) setAttached(isHeld)

    if (carrier?.body) {
      const cp = carrier.body.translation()
      const yaw = yawFromQuaternion(carrier.body.rotation())
      const [fx, fz] = forwardFromYaw(yaw)
      _target.set(
        cp.x + fx * BALL.holdForward,
        cp.y + BALL.holdUp,
        cp.z + fz * BALL.holdForward,
      )
      body.setTranslation({ x: _target.x, y: _target.y, z: _target.z }, true)
      // Carry the carrier's velocity so a release inherits real momentum.
      const cv = carrier.body.linvel()
      body.setLinvel(cv, true)
      body.setAngvel({ x: 0, y: 0, z: 0 }, true)
    }

    const p = body.translation()

    // Loose balls near a hoop get a gentle magnetic nudge toward the ring —
    // this is what makes the "magnetic hoop" fiction pay off in feel.
    if (!carrier) {
      for (const team of ['player', 'rival'] as const) {
        const hz = HOOP.z * TEAM[team].attackZ
        const dx = 0 - p.x
        const dz = hz - p.z
        const horizontal = Math.hypot(dx, dz)
        if (horizontal < HOOP.magnetRadius && p.y > HOOP.y - 1 && p.y < HOOP.y + 7) {
          const falloff = 1 - horizontal / HOOP.magnetRadius
          const scale = (HOOP.magnetStrength * falloff * delta) / Math.max(horizontal, 0.001)
          body.applyImpulse({ x: dx * scale, y: 0, z: dz * scale }, true)
        }
      }
    }

    // Respawn if the ball ever escapes the arena shell.
    if (p.y < -6 || Math.abs(p.x) > 90 || Math.abs(p.z) > 110) {
      body.setTranslation({ x: 0, y: 6, z: 0 }, true)
      body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      body.setAngvel({ x: 0, y: 0, z: 0 }, true)
      setCarrier(null)
    }

    runtime.prevBallPos[0] = runtime.ballPos[0]
    runtime.prevBallPos[1] = runtime.ballPos[1]
    runtime.prevBallPos[2] = runtime.ballPos[2]
    runtime.ballPos[0] = p.x
    runtime.ballPos[1] = p.y
    runtime.ballPos[2] = p.z

    // --- Cosmetics ------------------------------------------------------
    const spin = delta * (isHeld ? 5 : 2.2)
    if (coreRef.current) {
      coreRef.current.rotation.y += spin
      coreRef.current.rotation.x += spin * 0.6
    }
    if (shellRef.current) {
      shellRef.current.rotation.y -= spin * 0.8
      const s = 1 + Math.sin(performance.now() * 0.006) * 0.05
      shellRef.current.scale.setScalar(s)
    }
    if (lightRef.current) {
      lightRef.current.intensity = isHeld ? 26 : 16
    }

    // Energy tether: a stretched cylinder from carrier to ball.
    if (tetherRef.current) {
      if (carrier?.body) {
        const cp = carrier.body.translation()
        _carrierPos.set(cp.x, cp.y + 0.2, cp.z)
        _ballPos.set(p.x, p.y, p.z)
        const length = _carrierPos.distanceTo(_ballPos)
        _mid.addVectors(_carrierPos, _ballPos).multiplyScalar(0.5)
        tetherRef.current.position.copy(_mid)
        tetherRef.current.scale.set(1, Math.max(length, 0.001), 1)
        // The cylinder's own axis is +Y, so aim +Y down the carrier→ball line.
        tetherRef.current.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          _ballPos.clone().sub(_carrierPos).normalize(),
        )
        tetherRef.current.visible = true
      } else {
        tetherRef.current.visible = false
      }
    }
  })

  return (
    <>
      <RigidBody
        ref={bodyRef}
        colliders={false}
        position={[0, 8, 0]}
        restitution={BALL.restitution}
        friction={BALL.friction}
        linearDamping={BALL.linearDamping}
        angularDamping={0.35}
        ccd
        canSleep={false}
        name="ball"
      >
        <BallCollider args={[BALL.radius]} sensor={attached} />
        <ModelSlot assetKey="ball">
          <group>
            <mesh ref={coreRef} castShadow>
              <icosahedronGeometry args={[BALL.radius * 0.72, 1]} />
              <meshStandardMaterial
                color="#ffb020"
                emissive={new THREE.Color('#ffb020')}
                emissiveIntensity={2.2}
                toneMapped={false}
              />
            </mesh>
            <mesh ref={shellRef}>
              <icosahedronGeometry args={[BALL.radius, 2]} />
              <meshBasicMaterial
                color="#fff2c4"
                wireframe
                transparent
                opacity={0.85}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <pointLight ref={lightRef} color="#ffc247" intensity={16} distance={16} decay={2} />
          </group>
        </ModelSlot>
      </RigidBody>

      {/* Tether lives outside the body so it can span carrier → ball in world space. */}
      <mesh ref={tetherRef} visible={false}>
        <cylinderGeometry args={[0.06, 0.06, 1, 6, 1, true]} />
        <meshBasicMaterial
          color="#ffd27a"
          transparent
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </>
  )
}
