import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { HOOP, TEAM, hoopPositionFor, type TeamId } from '@/game/constants'
import { useGameStore } from '@/store/gameStore'
import { ModelSlot } from './ModelSlot'

/**
 * A floating magnetic hoop. The scoring test itself is positional and lives in
 * GameLogic — this component is purely the visual, plus a flash on score.
 */
export function Hoop({ team }: { team: TeamId }) {
  const position = hoopPositionFor(team)
  const color = TEAM[team].color
  const accent = TEAM[team].accent

  const ringRef = useRef<THREE.Mesh>(null)
  const haloRef = useRef<THREE.Mesh>(null)
  const frameRef = useRef<THREE.Group>(null)
  const flashRef = useRef(0)

  const lastScoreAt = useGameStore((s) => s.lastScoreAt)
  const seenScoreAt = useRef(0)

  useFrame(({ clock }, delta) => {
    if (lastScoreAt !== seenScoreAt.current) {
      seenScoreAt.current = lastScoreAt
      flashRef.current = 1
    }
    flashRef.current = Math.max(0, flashRef.current - delta * 1.6)

    const t = clock.elapsedTime
    if (frameRef.current) {
      frameRef.current.rotation.y = t * 0.35
      frameRef.current.position.y = Math.sin(t * 1.2) * 0.18
    }
    if (ringRef.current) {
      const mat = ringRef.current.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = 1.4 + Math.sin(t * 2) * 0.3 + flashRef.current * 5
    }
    if (haloRef.current) {
      const mat = haloRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.12 + flashRef.current * 0.55
      haloRef.current.scale.setScalar(1 + flashRef.current * 0.7)
    }
  })

  return (
    <ModelSlot assetKey="hoop">
      <group position={position}>
        {/* Scoring ring */}
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[HOOP.ringRadius, HOOP.tubeRadius, 12, 40]} />
          <meshStandardMaterial
            color={color}
            emissive={new THREE.Color(color)}
            emissiveIntensity={1.5}
            metalness={0.8}
            roughness={0.2}
            toneMapped={false}
          />
        </mesh>

        {/* Energy net */}
        <mesh position={[0, -1.1, 0]}>
          <coneGeometry args={[HOOP.ringRadius, 2.2, 16, 3, true]} />
          <meshBasicMaterial
            color={accent}
            wireframe
            transparent
            opacity={0.4}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>

        {/* Capture halo — shows the magnetic assist volume */}
        <mesh ref={haloRef} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[HOOP.ringRadius * 0.95, 32]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.12}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Counter-rotating suspension frame */}
        <group ref={frameRef}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]}>
            <torusGeometry args={[HOOP.ringRadius + 1.1, 0.09, 6, 6]} />
            <meshBasicMaterial color={accent} toneMapped={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, 0]}>
            <torusGeometry args={[HOOP.ringRadius + 0.7, 0.07, 6, 6]} />
            <meshBasicMaterial color={color} transparent opacity={0.7} toneMapped={false} />
          </mesh>
        </group>

        {/* Backboard, hung behind the ring with its lower edge at rim height */}
        <mesh position={[0, 1.15, TEAM[team].attackZ * 2.9]}>
          <boxGeometry args={[6.4, 3.8, 0.25]} />
          <meshStandardMaterial
            color="#050a16"
            emissive={new THREE.Color(color)}
            emissiveIntensity={0.5}
            metalness={0.7}
            roughness={0.3}
            transparent
            opacity={0.65}
          />
        </mesh>

        <pointLight color={color} intensity={45} distance={26} decay={2} position={[0, 1, 0]} />
      </group>
    </ModelSlot>
  )
}
