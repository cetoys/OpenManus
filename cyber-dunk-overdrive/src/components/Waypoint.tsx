import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { TEAM, hoopPositionFor } from '@/game/constants'
import { getEntity, runtime } from '@/game/runtime'

const _target = new THREE.Vector3()
const _self = new THREE.Vector3()

/**
 * A floating chevron above the player that points at whatever they should be
 * heading for: the orb when it is loose, their own hoop once they have it.
 *
 * The radar answers "where is everything"; this answers "which way do I go"
 * without the player having to look away from the track.
 */
export function Waypoint() {
  const group = useRef<THREE.Group>(null)
  const arrow = useRef<THREE.Mesh>(null)

  useFrame(({ clock }) => {
    const g = group.current
    const me = getEntity('player')
    if (!g || !me?.body) return

    if (!runtime.running) {
      g.visible = false
      return
    }
    g.visible = true

    const p = me.body.translation()
    _self.set(p.x, p.y, p.z)

    const carrying = runtime.carrier === 'player'
    if (carrying) {
      const [hx, hy, hz] = hoopPositionFor('player')
      _target.set(hx, hy, hz)
    } else {
      _target.set(runtime.ballPos[0], runtime.ballPos[1], runtime.ballPos[2])
    }

    // Hover above the rig and lie flat, pointing along the ground bearing.
    g.position.set(p.x, p.y + 2.3 + Math.sin(clock.elapsedTime * 3) * 0.08, p.z)
    const bearing = Math.atan2(_target.x - p.x, _target.z - p.z)
    g.rotation.y = bearing

    if (arrow.current) {
      const mat = arrow.current.material as THREE.MeshBasicMaterial
      mat.color.set(carrying ? TEAM.player.color : '#ffc247')
      const distance = Math.hypot(_target.x - p.x, _target.z - p.z)
      // Fade out once you are on top of the thing you were looking for.
      mat.opacity = distance < 8 ? Math.max(0, (distance - 3) / 5) * 0.85 : 0.85
    }
  })

  return (
    <group ref={group} visible={false}>
      {/* Small and depth-tested. Drawn large and always-on-top it covered the
          very track the player needed to see. */}
      <mesh ref={arrow} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.55]}>
        <coneGeometry args={[0.22, 0.6, 4]} />
        <meshBasicMaterial color="#ffc247" transparent opacity={0.85} toneMapped={false} />
      </mesh>
    </group>
  )
}
