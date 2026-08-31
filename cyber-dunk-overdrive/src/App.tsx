import { Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { GameScene } from './components/GameScene'
import { HUD } from './components/HUD'

export default function App() {
  return (
    <div className="relative h-full w-full overflow-hidden bg-void">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ fov: 62, near: 0.4, far: 420, position: [0, 16, -34] }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <Suspense fallback={null}>
          <GameScene />
        </Suspense>
      </Canvas>

      <HUD />

      {/* Vignette — cheap depth without a postprocessing pass. */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 52%, rgba(4,6,15,0.55) 100%)',
        }}
      />
    </div>
  )
}
