"use client"

import { useEffect, useRef, type RefObject } from "react"
import { Canvas, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js"
import AssistantCharacter from "./assistant-character"
import type { AssistantInput } from "./types"

const CAMERA_POSITION: [number, number, number] = [0.06, 1.46, 6.7]
const LOOK_AT: [number, number, number] = [0.02, 1.4, 0]

function CameraAim() {
  const camera = useThree((state) => state.camera)
  useEffect(() => {
    camera.lookAt(...LOOK_AT)
    camera.updateProjectionMatrix()
  }, [camera])
  return null
}

/**
 * Local studio reflections generated from three's RoomEnvironment so the glossy
 * silver body reflects light without fetching an HDR from the network.
 */
function StudioEnvironment() {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const environment = pmrem.fromScene(room, 0.04)
    scene.environment = environment.texture
    scene.environmentIntensity = 0.85

    return () => {
      scene.environment = null
      environment.dispose()
      pmrem.dispose()
      room.dispose()
    }
  }, [gl, scene])

  return null
}

export default function AssistantCanvas({
  inputRef,
  onReady,
}: {
  inputRef: RefObject<AssistantInput>
  onReady?: () => void
}) {
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  // Tell the overlay the character is actually on screen before it starts any
  // greeting or scroll choreography, so slow bundle loads never miss the wave.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => onReadyRef.current?.())
    return () => window.cancelAnimationFrame(frame)
  }, [])

  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: CAMERA_POSITION, fov: 30, near: 0.1, far: 30 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      style={{ background: "transparent", pointerEvents: "none" }}
    >
      <CameraAim />
      <StudioEnvironment />

      <ambientLight intensity={0.3} />
      <directionalLight position={[3.5, 5, 4]} intensity={1.7} color="#ffffff" />
      <directionalLight position={[-4, 2.5, 1.5]} intensity={1.1} color="#7dd3fc" />
      <pointLight position={[-2.4, 2.2, -2.4]} intensity={9} color="#38bdf8" distance={9} decay={2} />
      <pointLight position={[2.6, 1.2, -1.8]} intensity={5} color="#e0f2fe" distance={8} decay={2} />
      <pointLight position={[0, 0.1, -1.6]} intensity={5} color="#38bdf8" distance={6} decay={2} />

      <AssistantCharacter inputRef={inputRef} />
    </Canvas>
  )
}
