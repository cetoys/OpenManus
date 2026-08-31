import { useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { damp } from '@/game/math'
import { matcap } from '@/lib/textures'
import { ModelSlot } from './ModelSlot'
import { AndroidRider } from './AndroidRider'
import type { AssetKey } from '@/lib/assets'

interface VehicleModelProps {
  assetKey: AssetKey
  color: string
  accent: string
  /** 0..1 thruster intensity — drives the exhaust plume and rider tuck. */
  thrustRef: RefObject<number>
  /** -1..1 lateral slide, for banking the hull and the rider. */
  leanRef: RefObject<number>
  stunnedRef: RefObject<boolean>
}

/**
 * An open-frame hover speeder with a visible android pilot.
 *
 * Open rather than enclosed on purpose: the rider is the character the player
 * identifies with, and a canopy would hide them at every camera distance the
 * chase cam actually uses.
 */
export function VehicleModel({
  assetKey,
  color,
  accent,
  thrustRef,
  leanRef,
  stunnedRef,
}: VehicleModelProps) {
  const hull = useRef<THREE.Group>(null)
  const plume = useRef<THREE.Group>(null)
  const glow = useRef<THREE.Mesh>(null)
  const intakeL = useRef<THREE.Mesh>(null)
  const intakeR = useRef<THREE.Mesh>(null)

  const mats = useMemo(() => {
    const base = new THREE.Color(color)
    return {
      // MatCaps rather than lit materials: they bake a full lighting and
      // reflection setup into one lookup, which is what gives flat low-poly
      // panels a machined metal read no amount of extra lights would.
      shell: new THREE.MeshMatcapMaterial({
        matcap: matcap(color, accent),
        color: base.clone().multiplyScalar(0.34).addScalar(0.08),
      }),
      dark: new THREE.MeshMatcapMaterial({
        matcap: matcap('#3a4761', '#7f9cc4'),
        color: '#3e4b60',
      }),
      // toneMapped:false keeps these above the bloom threshold so the neon reads.
      neon: new THREE.MeshStandardMaterial({
        color,
        emissive: base,
        emissiveIntensity: 3.2,
        toneMapped: false,
      }),
      hot: new THREE.MeshStandardMaterial({
        color: accent,
        emissive: new THREE.Color(accent),
        emissiveIntensity: 3,
        toneMapped: false,
      }),
    }
  }, [color, accent])

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 1 / 20)
    const thrust = thrustRef.current ?? 0
    const lean = leanRef.current ?? 0
    const stunned = stunnedRef.current ?? false

    if (plume.current) {
      const flicker = thrust * (0.6 + Math.random() * 0.4)
      plume.current.scale.z = THREE.MathUtils.lerp(plume.current.scale.z, 0.2 + flicker * 2.2, 0.45)
      plume.current.scale.x = plume.current.scale.y = 0.5 + flicker * 0.35
      plume.current.visible = thrust > 0.04 && !stunned
    }
    if (glow.current) {
      const m = glow.current.material as THREE.MeshBasicMaterial
      m.opacity = stunned ? 0.08 : 0.28 + thrust * 0.5
    }
    // Intakes flare outward under load, like the rig is gulping air.
    const flare = 1 + thrust * 0.22
    if (intakeL.current) intakeL.current.scale.setScalar(damp(intakeL.current.scale.x, flare, 9, delta))
    if (intakeR.current) intakeR.current.scale.setScalar(damp(intakeR.current.scale.x, flare, 9, delta))

    if (hull.current) {
      hull.current.rotation.z = damp(hull.current.rotation.z, lean * 0.2, 8, delta)
      mats.neon.emissiveIntensity = stunned
        ? 0.25
        : damp(mats.neon.emissiveIntensity, 2 + thrust * 2.2, 8, delta)
    }
  })

  return (
    <ModelSlot assetKey={assetKey}>
      <group ref={hull} position={[0, -0.25, 0]}>
        {/* Spine of the hull */}
        <mesh position={[0, 0, -0.1]} material={mats.shell} castShadow>
          <boxGeometry args={[0.62, 0.3, 2.9]} />
        </mesh>
        {/* Prow */}
        <mesh position={[0, -0.02, 1.68]} rotation={[Math.PI / 2, 0, Math.PI / 4]} material={mats.shell} castShadow>
          <coneGeometry args={[0.46, 1.15, 4]} />
        </mesh>
        <mesh position={[0, 0.02, 1.9]} material={mats.hot}>
          <boxGeometry args={[0.1, 0.06, 0.5]} />
        </mesh>

        {/* Saddle the rider sits on */}
        <mesh position={[0, 0.2, -0.35]} rotation={[0.1, 0, 0]} material={mats.dark}>
          <boxGeometry args={[0.5, 0.14, 1]} />
        </mesh>

        {/* Side nacelles, canted outward */}
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.72, -0.04, 0.05]} rotation={[0, 0, -s * 0.14]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.shell} castShadow>
              <capsuleGeometry args={[0.24, 1.5, 6, 12]} />
            </mesh>
            {/* Intake ring at the front of each nacelle */}
            <mesh
              ref={s === -1 ? intakeL : intakeR}
              position={[0, 0, 0.88]}
              rotation={[Math.PI / 2, 0, 0]}
              material={mats.hot}
            >
              <torusGeometry args={[0.2, 0.05, 8, 16]} />
            </mesh>
            {/* Length-wise light bar */}
            <mesh position={[s * 0.2, 0, 0]} material={mats.neon}>
              <boxGeometry args={[0.06, 0.1, 1.7]} />
            </mesh>
            {/* Strut tying the nacelle to the spine */}
            <mesh position={[-s * 0.36, 0, -0.1]} rotation={[0, 0, s * 0.4]} material={mats.dark}>
              <boxGeometry args={[0.42, 0.1, 0.5]} />
            </mesh>
          </group>
        ))}

        {/* Handlebars the pilot grips */}
        <mesh position={[0, 0.36, 0.72]} rotation={[0, 0, Math.PI / 2]} material={mats.dark}>
          <cylinderGeometry args={[0.045, 0.045, 0.92, 10]} />
        </mesh>
        <mesh position={[0, 0.22, 0.66]} rotation={[0.5, 0, 0]} material={mats.dark}>
          <boxGeometry args={[0.2, 0.32, 0.1]} />
        </mesh>
        {/* Heads-up display pane */}
        <mesh position={[0, 0.46, 0.62]} rotation={[-0.42, 0, 0]} material={mats.hot}>
          <planeGeometry args={[0.5, 0.22]} />
        </mesh>

        {/* Tail fin and rear light bar */}
        <mesh position={[0, 0.34, -1.4]} material={mats.neon}>
          <boxGeometry args={[1.05, 0.08, 0.34]} />
        </mesh>
        <mesh position={[0, 0.16, -1.42]} material={mats.dark}>
          <boxGeometry args={[0.1, 0.4, 0.3]} />
        </mesh>
        <mesh position={[0, -0.02, -1.62]} material={mats.hot}>
          <boxGeometry args={[0.92, 0.07, 0.06]} />
        </mesh>

        {/* Main thrusters */}
        {[-0.34, 0.34].map((x) => (
          <mesh key={x} position={[x, 0.02, -1.55]} rotation={[Math.PI / 2, 0, 0]} material={mats.dark}>
            <cylinderGeometry args={[0.19, 0.23, 0.34, 12]} />
          </mesh>
        ))}

        <group ref={plume} position={[0, 0.02, -1.85]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.34, 1, 12, 1, true]} />
            <meshBasicMaterial
              color={accent}
              transparent
              opacity={0.65}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.12]} scale={0.5}>
            <coneGeometry args={[0.34, 1, 12, 1, true]} />
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={0.9}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* Hover cushion on the deck */}
        <mesh ref={glow} position={[0, -0.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.6, 28]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.3}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        <group position={[0, 0.3, -0.22]} scale={1.32}>
          <AndroidRider
            color={color}
            accent={accent}
            thrustRef={thrustRef}
            leanRef={leanRef}
            stunnedRef={stunnedRef}
          />
        </group>
      </group>
    </ModelSlot>
  )
}
