import { Physics } from '@react-three/rapier'
import { Environment, Lightformer } from '@react-three/drei'
import { AdaptiveEffects } from './Quality'
import { useGameStore } from '@/store/gameStore'
import { ARENA, GRAVITY } from '@/game/constants'
import { Arena } from './Arena'
import { Ball } from './Ball'
import { PlayerVehicle } from './PlayerVehicle'
import { AIEnemy, type AIEnemyProps } from './AIEnemy'
import { GameLogic } from './GameLogic'
import { CameraRig } from './CameraRig'
import { Effects } from './Effects'
import { TireEffects } from './TireEffects'
import { Waypoint } from './Waypoint'
import { Surroundings } from './Surroundings'

/**
 * Bot roster. Rivals defend the +Z hoop, the ally lines up alongside the
 * player in the -Z half.
 */
const BOTS: AIEnemyProps[] = [
  { id: 'ally-7', label: 'ALLY-7', team: 'player', spawn: [-12, 1.4, -20], yaw: 0, skill: 0.62 },
  { id: 'cyborg-x', label: 'CYBORG-X', team: 'rival', spawn: [9, 1.4, 18], yaw: Math.PI, skill: 0.82 },
  { id: 'cyborg-v', label: 'CYBORG-V', team: 'rival', spawn: [-9, 1.4, 22], yaw: Math.PI, skill: 0.66 },
  { id: 'cyborg-z', label: 'CYBORG-Z', team: 'rival', spawn: [0, 1.4, 29], yaw: Math.PI, skill: 0.74 },
]

export function GameScene() {
  const quality = useGameStore((s) => s.quality)
  const qualityLocked = useGameStore((s) => s.qualityLocked)
  const downgradeQuality = useGameStore((s) => s.downgradeQuality)

  return (
    <>
      <color attach="background" args={['#0b1226']} />
      {/* Fog starts well past the play area: pulling it in was hiding the far
          half of the arena and leaving players with nothing to navigate by. */}
      <fog attach="fog" args={['#0b1226', 150, 460]} />

      {/*
        Reflections come from hand-placed lightformers rather than an HDRI:
        a preset would fetch from a CDN, and the arena's look is defined by a
        few hard neon strips anyway, which is exactly what these are.
      */}
      <Environment resolution={128} frames={1}>
        <Lightformer intensity={2.2} color="#22e4ff" position={[-14, 12, 0]} scale={[22, 3, 1]} rotation={[0, Math.PI / 2, 0]} />
        <Lightformer intensity={2.2} color="#ff2fd0" position={[14, 12, 0]} scale={[22, 3, 1]} rotation={[0, -Math.PI / 2, 0]} />
        <Lightformer intensity={1.4} color="#8b5cff" position={[0, 16, -20]} scale={[16, 3, 1]} />
        <Lightformer intensity={1.4} color="#b6ff3a" position={[0, 16, 20]} scale={[16, 3, 1]} />
        <Lightformer intensity={0.6} color="#0a1830" position={[0, -6, 0]} scale={[40, 40, 1]} rotation={[Math.PI / 2, 0, 0]} />
      </Environment>

      {/* Lit like a stadium, not a cave. The arena previously fell to near
          black a few metres out, which is what made it unreadable. */}
      {/*
        Brightness comes from ambient and hemisphere light plus emissive
        surfaces, all of which are nearly free. A rig of dynamic point lights
        bought the same look at about a quarter of the frame budget.
      */}
      <ambientLight intensity={2.3} color="#93aaff" />
      <hemisphereLight intensity={2.4} color="#6fdcff" groundColor="#33235a" />
      <directionalLight
        position={[28, 46, 22]}
        intensity={2.2}
        color="#cfe4ff"
        castShadow={quality === 'high'}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-ARENA.halfX - 8}
        shadow-camera-right={ARENA.halfX + 8}
        shadow-camera-top={ARENA.halfZ + 8}
        shadow-camera-bottom={-ARENA.halfZ - 8}
        shadow-camera-near={1}
        shadow-camera-far={140}
        shadow-bias={-0.0006}
      />
      {/* Rim lights give the arena its two-tone neon read. */}
      <directionalLight position={[-30, 34, -40]} intensity={1.1} color="#7fc4ff" />
      {/* One overhead fill. The team-coloured wash now comes from the arena's
          own emissive surfaces rather than a ring of dynamic lights. */}
      <pointLight position={[0, 26, 0]} intensity={1400} distance={150} decay={2} color="#cfe4ff" />

      <Surroundings />

      <Physics gravity={GRAVITY} timeStep={1 / 60}>
        <Arena />
        <Ball />
        <PlayerVehicle />
        {BOTS.map((bot) => (
          <AIEnemy key={bot.id} {...bot} />
        ))}
        {/* Inside Physics: the chase camera raycasts against the world so it
            cannot end up behind a wall or inside the ramp. */}
        <CameraRig />
      </Physics>

      <GameLogic />
      <Waypoint />
      <Effects />
      <TireEffects />

      <AdaptiveEffects mode={quality} locked={qualityLocked} onDowngrade={downgradeQuality} />
    </>
  )
}
