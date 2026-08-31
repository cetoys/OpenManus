import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { forwardFromYaw, yawFromQuaternion } from '@/game/math'
import { getEntity, runtime } from '@/game/runtime'
import { useGameStore } from '@/store/gameStore'

const _desired = new THREE.Vector3()
const _look = new THREE.Vector3()

/**
 * Chase camera. Pulls back and rises with speed so a boosted run feels fast,
 * and adds a decaying positional shake driven by `runtime.shake`.
 * Outside a live match it slowly orbits the arena as a menu backdrop.
 */
export function CameraRig() {
  const { camera } = useThree()
  const smoothed = useRef(new THREE.Vector3(0, 12, -30))
  const lookAt = useRef(new THREE.Vector3(0, 2, 0))
  const phase = useGameStore((s) => s.phase)

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 30)
    const player = getEntity('player')

    if (phase === 'menu' || !player?.body) {
      const t = clock.elapsedTime * 0.16
      _desired.set(Math.sin(t) * 96, 44, Math.cos(t) * 96)
      _look.set(0, 5, 0)
    } else {
      const p = player.body.translation()
      const v = player.body.linvel()
      const yaw = yawFromQuaternion(player.body.rotation())
      const [fx, fz] = forwardFromYaw(yaw)
      const speed = Math.hypot(v.x, v.z)

      const distance = 9.4 + speed * 0.16
      const height = 4.5 + speed * 0.05 + Math.max(0, p.y) * 0.35

      _desired.set(p.x - fx * distance, p.y + height, p.z - fz * distance)
      // Aim ahead of the rig so the player sees where they're going, not where they are.
      _look.set(p.x + fx * 4.5, p.y + 1.5, p.z + fz * 4.5)
    }

    // Exponential smoothing keeps the follow frame-rate independent.
    const posRate = phase === 'menu' ? 1.2 : 6.5
    smoothed.current.lerp(_desired, 1 - Math.exp(-posRate * delta))
    lookAt.current.lerp(_look, 1 - Math.exp(-9 * delta))

    camera.position.copy(smoothed.current)

    if (runtime.shake > 0.001) {
      const s = runtime.shake
      camera.position.x += (Math.random() - 0.5) * s
      camera.position.y += (Math.random() - 0.5) * s * 0.8
      camera.position.z += (Math.random() - 0.5) * s
    }

    camera.lookAt(lookAt.current)
    if (runtime.shake > 0.001) {
      camera.rotateZ((Math.random() - 0.5) * runtime.shake * 0.05)
    }
  })

  return null
}
