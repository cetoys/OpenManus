import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ModelSlot } from './ModelSlot'
import type { AssetKey } from '@/lib/assets'

interface VehicleModelProps {
  assetKey: AssetKey
  color: string
  accent: string
  /** 0..1 thruster intensity — drives the exhaust plume. */
  thrustRef: React.RefObject<number>
  stunnedRef: React.RefObject<boolean>
}

/**
 * Procedural "cyber car" — a low-slung wedge with a canopy, side pods, wheels
 * and twin thruster nozzles. Purely cosmetic: the physics body is a sphere.
 */
export function VehicleModel({ assetKey, color, accent, thrustRef, stunnedRef }: VehicleModelProps) {
  const flameRef = useRef<THREE.Group>(null)
  const glowRef = useRef<THREE.Mesh>(null)
  const bodyRef = useRef<THREE.Group>(null)

  const materials = useMemo(() => {
    // Tinting the shell with a dark wash of the team colour (rather than a
    // neutral navy) is what makes a rig readable as friend or foe at speed.
    const shell = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color).multiplyScalar(0.16).addScalar(0.02),
      emissive: new THREE.Color(color),
      emissiveIntensity: 0.14,
      metalness: 0.85,
      roughness: 0.3,
    })
    const trim = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color),
      emissiveIntensity: 1.6,
      metalness: 0.5,
      roughness: 0.3,
    })
    const glass = new THREE.MeshStandardMaterial({
      color: '#060a16',
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.4,
      metalness: 0.25,
      roughness: 0.06,
      transparent: true,
      opacity: 0.62,
    })
    const rubber = new THREE.MeshStandardMaterial({
      color: '#05070d',
      metalness: 0.2,
      roughness: 0.9,
    })
    return { shell, trim, glass, rubber }
  }, [color, accent])

  useFrame((_, delta) => {
    const thrust = thrustRef.current ?? 0
    const stunned = stunnedRef.current ?? false

    if (flameRef.current) {
      // The plume stretches with throttle and flickers so it never looks static.
      const target = thrust * (0.55 + Math.random() * 0.45)
      flameRef.current.scale.z = THREE.MathUtils.lerp(flameRef.current.scale.z, 0.2 + target * 3.2, 0.4)
      flameRef.current.scale.x = flameRef.current.scale.y = 0.7 + target * 0.5
      flameRef.current.visible = thrust > 0.05
    }

    if (glowRef.current) {
      const mat = glowRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = 0.25 + thrust * 0.55
    }

    if (bodyRef.current) {
      // A stunned rig judders and drops its lighting.
      bodyRef.current.rotation.z = stunned ? Math.sin(performance.now() * 0.05) * 0.16 : 0
      bodyRef.current.position.y = stunned ? Math.sin(performance.now() * 0.04) * 0.05 : 0
      materials.trim.emissiveIntensity = stunned
        ? 0.25
        : THREE.MathUtils.lerp(materials.trim.emissiveIntensity, 1.2 + thrust * 1.4, delta * 8)
    }
  })

  const wheel = (x: number, z: number) => (
    <mesh key={`${x}:${z}`} position={[x, -0.62, z]} rotation={[0, 0, Math.PI / 2]} material={materials.rubber} castShadow>
      <cylinderGeometry args={[0.36, 0.36, 0.26, 14]} />
    </mesh>
  )

  return (
    <ModelSlot assetKey={assetKey}>
      <group ref={bodyRef}>
        {/* Main chassis wedge */}
        <mesh position={[0, -0.15, 0]} material={materials.shell} castShadow>
          <boxGeometry args={[1.5, 0.44, 3.1]} />
        </mesh>
        {/* Nose cone */}
        <mesh position={[0, -0.16, 1.78]} rotation={[Math.PI / 2, 0, 0]} material={materials.shell} castShadow>
          <coneGeometry args={[0.62, 1, 4]} />
        </mesh>
        {/* Canopy */}
        <mesh position={[0, 0.24, -0.1]} material={materials.glass}>
          <boxGeometry args={[1.02, 0.5, 1.5]} />
        </mesh>
        {/* Neon spine + skirts */}
        <mesh position={[0, 0.09, 0]} material={materials.trim}>
          <boxGeometry args={[0.3, 0.09, 3]} />
        </mesh>
        <mesh position={[-0.79, -0.28, 0]} material={materials.trim}>
          <boxGeometry args={[0.1, 0.2, 2.7]} />
        </mesh>
        <mesh position={[0.79, -0.28, 0]} material={materials.trim}>
          <boxGeometry args={[0.1, 0.2, 2.7]} />
        </mesh>
        {/* Rear wing */}
        <mesh position={[0, 0.34, -1.45]} material={materials.trim}>
          <boxGeometry args={[1.6, 0.07, 0.42]} />
        </mesh>
        <mesh position={[-0.6, 0.15, -1.45]} material={materials.shell}>
          <boxGeometry args={[0.08, 0.4, 0.3]} />
        </mesh>
        <mesh position={[0.6, 0.15, -1.45]} material={materials.shell}>
          <boxGeometry args={[0.08, 0.4, 0.3]} />
        </mesh>

        {[-0.62, 0.62].map((x) => [wheel(x, 1.05), wheel(x, -1.05)])}

        {/* Thruster nozzles */}
        <mesh position={[-0.38, -0.13, -1.6]} material={materials.shell}>
          <cylinderGeometry args={[0.2, 0.24, 0.3, 10]} />
        </mesh>
        <mesh position={[0.38, -0.13, -1.6]} material={materials.shell}>
          <cylinderGeometry args={[0.2, 0.24, 0.3, 10]} />
        </mesh>

        {/* Exhaust plume — scaled along Z by the thrust ref each frame */}
        <group ref={flameRef} position={[0, -0.13, -1.85]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.3, 1, 10, 1, true]} />
            <meshBasicMaterial
              color={accent}
              transparent
              opacity={0.7}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.1]} scale={0.55}>
            <coneGeometry args={[0.3, 1, 10, 1, true]} />
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={0.85}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>

        {/* Ground glow disc */}
        <mesh ref={glowRef} position={[0, -0.92, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.5, 24]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.3}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
    </ModelSlot>
  )
}
