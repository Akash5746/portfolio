"use client"

import { Suspense, useEffect, useRef } from "react"
import { Canvas, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import SpiderModel from "./SpiderModel"
import type { SpiderAnimationController } from "./animation-controller"

const CAMERA_POSITION: [number, number, number] = [0.14, 1.86, 9.2]
const LOOK_AT: [number, number, number] = [0, 1.76, 0]

function CameraAim() {
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    camera.lookAt(...LOOK_AT)
    camera.updateProjectionMatrix()
  }, [camera])
  return null
}

/**
 * Local studio reflections from three's RoomEnvironment — the suit picks up soft studio
 * highlights without downloading any HDR maps.
 */
function StudioEnvironment() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const environment = pmrem.fromScene(room, 0.04)
    scene.environment = environment.texture
    scene.environmentIntensity = 1.0

    return () => {
      scene.environment = null
      environment.dispose()
      pmrem.dispose()
      room.dispose()
    }
  }, [gl, scene])

  return null
}

export default function SpiderCanvas({
  controller,
  onReady,
}: {
  controller: SpiderAnimationController
  onReady?: () => void
}) {
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: CAMERA_POSITION, fov: 30, near: 0.1, far: 40 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      style={{ background: "transparent", pointerEvents: "none" }}
    >
      <CameraAim />
      <StudioEnvironment />

      <ambientLight intensity={0.38} />
      <directionalLight position={[3.2, 5.5, 4.5]} intensity={2.4} color="#ffffff" />
      <directionalLight position={[-4.2, 3.2, 2.5]} intensity={0.7} color="#9ec5ff" />
      <pointLight position={[-2.6, 3.0, -2.8]} intensity={18} color="#ff3b4d" distance={11} decay={2} />
      <pointLight position={[2.6, 2.4, -2.6]} intensity={16} color="#3b82f6" distance={11} decay={2} />
      <pointLight position={[0, 2.2, 3.2]} intensity={2.2} color="#fff1e6" distance={7} decay={2} />

      <Suspense fallback={null}>
        <SpiderModel controller={controller} onReady={() => onReadyRef.current?.()} />
      </Suspense>
    </Canvas>
  )
}
