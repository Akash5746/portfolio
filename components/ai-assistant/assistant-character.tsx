"use client"

import { useEffect, useMemo, useRef, type RefObject } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { POSES, cloneArm, type ArmPose, type Vec3 } from "./character-poses"
import type { AssistantInput, GestureName } from "./types"

type Side = 1 | -1
type ArmKey = "right" | "left"

interface ArmRig {
  shoulder: THREE.Group
  elbow: THREE.Group
  wrist: THREE.Group
  thumb: THREE.Group
  fingers: THREE.Group[]
}

interface Materials {
  body: THREE.MeshPhysicalMaterial
  silver: THREE.MeshPhysicalMaterial
  dark: THREE.MeshPhysicalMaterial
  visor: THREE.MeshPhysicalMaterial
  glow: THREE.MeshStandardMaterial
  glowSoft: THREE.MeshStandardMaterial
  eye: THREE.MeshStandardMaterial
}

function createMaterials(): Materials {
  const body = new THREE.MeshPhysicalMaterial({
    color: "#eef2f7",
    metalness: 0.42,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.15,
  })
  const silver = new THREE.MeshPhysicalMaterial({
    color: "#b9c4d2",
    metalness: 0.92,
    roughness: 0.24,
    envMapIntensity: 1.35,
  })
  const dark = new THREE.MeshPhysicalMaterial({
    color: "#0e1a28",
    metalness: 0.6,
    roughness: 0.32,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
    envMapIntensity: 0.9,
  })
  const visor = new THREE.MeshPhysicalMaterial({
    color: "#04101c",
    metalness: 0.25,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
  })
  const glow = new THREE.MeshStandardMaterial({
    color: "#7dd3fc",
    emissive: "#22d3ee",
    emissiveIntensity: 2.2,
    roughness: 0.3,
    metalness: 0.1,
    toneMapped: false,
  })
  const glowSoft = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0ea5e9",
    emissiveIntensity: 1.1,
    roughness: 0.35,
    metalness: 0.2,
    toneMapped: false,
  })
  const eye = new THREE.MeshStandardMaterial({
    color: "#e6faff",
    emissive: "#aeeaff",
    emissiveIntensity: 3.2,
    roughness: 0.2,
    metalness: 0,
    toneMapped: false,
  })
  return { body, silver, dark, visor, glow, glowSoft, eye }
}

const SHOULDER: Vec3 = [0.53, 1.2, 0]
const HEAD_Y = 1.6

// Order matches the finger curl tuple: index, middle, ring, pinky.
const FINGER_X = [0.094, 0.033, -0.032, -0.096]
const FINGER_SCALE = [1, 1.08, 1, 0.86]
const EYE_X = [-0.165, 0.165]
const EYE_Y = 0.445
const BROW_SIDE = [-1, 1]

const targetArm: ArmPose = {
  shoulder: [0, 0, 0],
  elbow: [0, 0, 0],
  wrist: [0, 0, 0],
  fingers: [0, 0, 0, 0],
  thumb: [0, 0, 0],
}

function dampVec(current: number[], target: readonly number[], lambda: number, dt: number) {
  for (let i = 0; i < current.length; i++) {
    current[i] = THREE.MathUtils.damp(current[i], target[i], lambda, dt)
  }
}

function addOscillation(
  gesture: GestureName,
  key: ArmKey,
  out: ArmPose,
  gt: number,
  amplitude: number,
) {
  switch (gesture) {
    case "wave":
    case "contact": {
      if (key === "right") {
        const w = gt * 9
        out.shoulder[2] += amplitude * 0.1 * Math.sin(w)
        out.elbow[2] += amplitude * 0.17 * Math.sin(w + 0.5)
        out.wrist[2] += amplitude * 0.24 * Math.sin(w + 1.0)
        out.wrist[0] += amplitude * 0.06 * Math.sin(gt * 4.5)
      } else {
        out.shoulder[2] += amplitude * 0.04 * Math.sin(gt * 2.2)
      }
      break
    }
    case "lookDown": {
      const w = gt * 3.4
      out.shoulder[0] += amplitude * 0.04 * Math.sin(w)
      out.elbow[0] += amplitude * 0.09 * Math.sin(w + 0.6)
      out.wrist[0] += amplitude * 0.07 * Math.sin(w + 0.9)
      break
    }
    case "lookUp": {
      const w = gt * 3.4
      out.shoulder[2] += amplitude * 0.06 * Math.sin(w)
      out.elbow[0] += amplitude * 0.08 * Math.sin(w + 0.5)
      out.wrist[0] += amplitude * 0.07 * Math.sin(w + 0.8)
      break
    }
    case "point": {
      if (key === "left") {
        const w = gt * 4.4
        out.shoulder[2] += amplitude * 0.05 * Math.sin(w)
        out.elbow[2] += amplitude * 0.04 * Math.sin(w + 0.6)
      }
      break
    }
    case "present": {
      const w = gt * 1.9
      const phase = key === "right" ? 0 : Math.PI
      out.shoulder[2] += amplitude * 0.09 * Math.sin(w + phase)
      out.shoulder[0] += amplitude * 0.05 * Math.sin(w + 0.4)
      out.wrist[0] += amplitude * 0.06 * Math.sin(w + 0.8)
      break
    }
    case "thumbsUp": {
      if (key === "right") {
        const w = gt * 5.2
        out.elbow[2] += amplitude * 0.06 * Math.sin(w)
        out.shoulder[2] += amplitude * 0.025 * Math.sin(w)
      }
      break
    }
    default:
      break
  }
}

function poseArm(
  rig: ArmRig,
  side: Side,
  pose: ArmPose,
  gesture: GestureName,
  key: ArmKey,
  gt: number,
  amplitude: number,
  current: ArmPose,
  dt: number,
) {
  targetArm.shoulder[0] = pose.shoulder[0]
  targetArm.shoulder[1] = pose.shoulder[1]
  targetArm.shoulder[2] = pose.shoulder[2]
  targetArm.elbow[0] = pose.elbow[0]
  targetArm.elbow[1] = pose.elbow[1]
  targetArm.elbow[2] = pose.elbow[2]
  targetArm.wrist[0] = pose.wrist[0]
  targetArm.wrist[1] = pose.wrist[1]
  targetArm.wrist[2] = pose.wrist[2]
  targetArm.fingers[0] = pose.fingers[0]
  targetArm.fingers[1] = pose.fingers[1]
  targetArm.fingers[2] = pose.fingers[2]
  targetArm.fingers[3] = pose.fingers[3]
  targetArm.thumb[0] = pose.thumb[0]
  targetArm.thumb[1] = pose.thumb[1]
  targetArm.thumb[2] = pose.thumb[2]

  addOscillation(gesture, key, targetArm, gt, amplitude)

  dampVec(current.shoulder, targetArm.shoulder, 11, dt)
  dampVec(current.elbow, targetArm.elbow, 11, dt)
  dampVec(current.wrist, targetArm.wrist, 11, dt)
  dampVec(current.fingers, targetArm.fingers, 15, dt)
  dampVec(current.thumb, targetArm.thumb, 15, dt)

  rig.shoulder.rotation.set(current.shoulder[0], current.shoulder[1] * side, current.shoulder[2] * side)
  rig.elbow.rotation.set(current.elbow[0], current.elbow[1] * side, current.elbow[2] * side)
  rig.wrist.rotation.set(current.wrist[0], current.wrist[1] * side, current.wrist[2] * side)
  rig.thumb.rotation.set(current.thumb[0], current.thumb[1] * side, current.thumb[2] * side)
  for (let i = 0; i < rig.fingers.length; i++) {
    rig.fingers[i].rotation.x = -current.fingers[i]
  }
}

function Arm({
  side,
  rigs,
  mats,
}: {
  side: Side
  rigs: RefObject<Partial<Record<ArmKey, ArmRig>>>
  mats: Materials
}) {
  const shoulder = useRef<THREE.Group>(null!)
  const elbow = useRef<THREE.Group>(null!)
  const wrist = useRef<THREE.Group>(null!)
  const thumb = useRef<THREE.Group>(null!)
  const fingerRefs = useRef<Array<THREE.Group | null>>([null, null, null, null])

  useEffect(() => {
    rigs.current[side === 1 ? "right" : "left"] = {
      shoulder: shoulder.current,
      elbow: elbow.current,
      wrist: wrist.current,
      thumb: thumb.current,
      fingers: fingerRefs.current.filter(Boolean) as THREE.Group[],
    }
  }, [rigs, side])

  return (
    <group ref={shoulder} position={[side * SHOULDER[0], SHOULDER[1], SHOULDER[2]]}>
      <mesh material={mats.silver}>
        <sphereGeometry args={[0.185, 32, 24]} />
      </mesh>

      {/* upper arm */}
      <mesh material={mats.body} position={[0, -0.235, 0]}>
        <capsuleGeometry args={[0.115, 0.26, 8, 24]} />
      </mesh>

      <group ref={elbow} position={[0, -0.46, 0]}>
        <mesh material={mats.dark}>
          <sphereGeometry args={[0.12, 24, 18]} />
        </mesh>

        {/* forearm */}
        <mesh material={mats.body} position={[0, -0.19, 0]}>
          <capsuleGeometry args={[0.1, 0.2, 8, 24]} />
        </mesh>
        <mesh material={mats.silver} position={[0, -0.345, 0]}>
          <cylinderGeometry args={[0.107, 0.107, 0.055, 24]} />
        </mesh>

        <group ref={wrist} position={[0, -0.38, 0]}>
          {/* palm */}
          <mesh material={mats.body} position={[0, -0.13, 0]} scale={[1, 1.02, 0.6]}>
            <sphereGeometry args={[0.145, 24, 18]} />
          </mesh>

          {FINGER_X.map((x, i) => (
            <group
              key={i}
              ref={(node) => {
                fingerRefs.current[i] = node
              }}
              position={[side * x, -0.225, 0.015]}
            >
              <mesh
                material={mats.body}
                position={[0, -0.078, 0]}
                scale={[1, FINGER_SCALE[i], 1]}
              >
                <capsuleGeometry args={[0.034, 0.1, 6, 14]} />
              </mesh>
            </group>
          ))}

          <group ref={thumb} position={[side * 0.13, -0.08, 0.03]}>
            <mesh
              material={mats.body}
              position={[side * 0.075, 0, 0]}
              rotation={[0, 0, (side * Math.PI) / 2]}
            >
              <capsuleGeometry args={[0.036, 0.1, 6, 14]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  )
}

export default function AssistantCharacter({
  inputRef,
}: {
  inputRef: RefObject<AssistantInput>
}) {
  const mats = useMemo(createMaterials, [])
  useEffect(() => {
    return () => {
      Object.values(mats).forEach((material) => material.dispose())
    }
  }, [mats])

  const root = useRef<THREE.Group>(null!)
  const body = useRef<THREE.Group>(null!)
  const head = useRef<THREE.Group>(null!)
  const halo = useRef<THREE.Mesh>(null!)
  const mouth = useRef<THREE.Mesh>(null!)
  const sparks = useRef<THREE.Group>(null!)
  const brows = useRef<Array<THREE.Mesh | null>>([null, null])
  const eyes = useRef<Array<THREE.Group | null>>([null, null])
  const rigs = useRef<Partial<Record<ArmKey, ArmRig>>>({})

  const anim = useRef({
    right: cloneArm(POSES.idle.right),
    left: cloneArm(POSES.idle.left),
    head: [0.02, 0, 0] as Vec3,
    smooth: { happy: 0, brow: 0, dwell: 0, pointerX: 0, pointerY: 0, intro: 1 },
    blinkStart: -10,
    blinkNext: 1.6,
    gesture: "idle" as GestureName,
    gestureId: -1,
    gestureStart: 0,
  })

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const input = inputRef.current
    const pose = POSES[input.gesture] ?? POSES.idle
    const s = anim.current
    const amplitude = input.reducedMotion ? 0.35 : 1

    if (s.gestureId !== input.gestureId) {
      s.gestureId = input.gestureId
      s.gesture = input.gesture
      s.gestureStart = t
    }
    const gt = t - s.gestureStart

    const right = rigs.current.right
    const left = rigs.current.left
    if (right) poseArm(right, 1, pose.right, s.gesture, "right", gt, amplitude, s.right, dt)
    if (left) poseArm(left, -1, pose.left, s.gesture, "left", gt, amplitude, s.left, dt)

    const smooth = s.smooth
    smooth.pointerX = THREE.MathUtils.damp(smooth.pointerX, input.pointer.x, 3.5, dt)
    smooth.pointerY = THREE.MathUtils.damp(smooth.pointerY, input.pointer.y, 3.5, dt)
    smooth.happy = THREE.MathUtils.damp(smooth.happy, pose.happy, 5, dt)
    smooth.brow = THREE.MathUtils.damp(smooth.brow, pose.brow, 5, dt)
    smooth.dwell = THREE.MathUtils.damp(smooth.dwell, input.dwell ? 1 : 0, 2.4, dt)
    smooth.intro = THREE.MathUtils.damp(smooth.intro, 0, 3.4, dt)
    const px = smooth.pointerX
    const py = smooth.pointerY

    // Head: gesture pose + cursor tracking + gentle sway once settled on a section.
    const dwellSway = smooth.dwell * amplitude * 0.44 * Math.sin(t * 1.85)
    dampVec(
      s.head,
      [
        pose.head[0] + py * 0.15 * amplitude + Math.sin(t * 0.9 + 1.3) * 0.018 * amplitude,
        pose.head[1] + px * 0.26 * amplitude + dwellSway + Math.sin(t * 0.55) * 0.03 * amplitude,
        pose.head[2] - px * 0.05 * amplitude + dwellSway * 0.18,
      ],
      5.5,
      dt,
    )
    head.current.rotation.set(s.head[0], s.head[1], s.head[2])
    head.current.position.y = HEAD_Y + Math.sin(t * 1.55 + 1.2) * 0.012 * amplitude

    // Blinking
    if (t > s.blinkNext) {
      s.blinkStart = t
      s.blinkNext = t + 2.1 + Math.random() * 3.2
    }
    const blinkProgress = (t - s.blinkStart) / 0.17
    let blink = 1
    if (blinkProgress >= 0 && blinkProgress < 1) {
      const close = blinkProgress < 0.4 ? blinkProgress / 0.4 : 1 - (blinkProgress - 0.4) / 0.6
      const eased = close * close * (3 - 2 * close)
      blink = 1 - 0.94 * eased
    }

    const eyeScaleY = Math.max((1 - 0.24 * smooth.happy) * blink, 0.05)
    const eyeScaleX = 1 + 0.05 * smooth.happy
    const gazeX = px * 0.052 * amplitude
    const gazeY = -py * 0.036 * amplitude
    eyes.current.forEach((eye) => {
      if (!eye) return
      eye.scale.set(eyeScaleX, eyeScaleY, 1)
      eye.position.set(gazeX, gazeY, 0)
    })

    brows.current.forEach((brow, i) => {
      if (!brow) return
      const side = BROW_SIDE[i]
      brow.position.y = 0.625 + smooth.brow * 0.028 + Math.sin(t * 1.55) * 0.004
      brow.rotation.z = side * 0.16 + side * smooth.brow * 0.05
    })

    if (mouth.current) {
      const talk = 1 + Math.sin(t * 1.7) * 0.05 * amplitude
      mouth.current.scale.set(1 + smooth.happy * 0.1, (1 + smooth.happy * 0.42) * talk, 1)
      mouth.current.position.y = 0.275 + smooth.happy * 0.012
    }

    const pulse = 1 + Math.sin(t * 2.1) * 0.16 * amplitude + smooth.happy * 0.3
    mats.glow.emissiveIntensity = 2.2 * pulse
    mats.eye.emissiveIntensity = 3.2 * pulse
    mats.glowSoft.emissiveIntensity = 1.05 * pulse

    if (halo.current) {
      halo.current.position.y = 1.17 + Math.sin(t * 1.9 + 0.7) * 0.035 * amplitude
      halo.current.rotation.z = Math.sin(t * 0.75) * 0.08 * amplitude
    }
    if (sparks.current) sparks.current.rotation.y = t * 1.15 * amplitude

    // Whole-body breathing, entrance float and subtle bounce during happy gestures.
    const bounce =
      s.gesture === "thumbsUp" || s.gesture === "present"
        ? Math.sin(t * 3.1) * 0.022 * smooth.happy
        : 0
    root.current.position.y =
      -0.5 * smooth.intro + Math.sin(t * 1.55) * 0.035 * amplitude + bounce
    root.current.scale.setScalar(1 - 0.14 * smooth.intro)

    const lean = s.gesture === "point" ? 0.05 : s.gesture === "present" ? 0.02 : 0
    body.current.rotation.y = THREE.MathUtils.damp(
      body.current.rotation.y,
      px * 0.1 * amplitude,
      3,
      dt,
    )
    body.current.rotation.z = THREE.MathUtils.damp(
      body.current.rotation.z,
      lean + Math.sin(t * 0.7) * 0.018 * amplitude,
      3,
      dt,
    )
    body.current.rotation.x = THREE.MathUtils.damp(body.current.rotation.x, py * 0.035 * amplitude, 3, dt)
    body.current.scale.set(1, 1 + Math.sin(t * 1.55 + 0.6) * 0.012 * amplitude, 1)
  })

  return (
    <group ref={root}>
      <group ref={body}>
        {/* Torso */}
        <mesh material={mats.body} position={[0, 0.84, 0]} scale={[1.08, 1, 0.9]}>
          <capsuleGeometry args={[0.42, 0.5, 12, 40]} />
        </mesh>

        {/* Blue trim seam around the torso */}
        <mesh
          material={mats.glowSoft}
          position={[0, 0.56, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[1.08, 0.9, 1]}
        >
          <torusGeometry args={[0.423, 0.019, 10, 56]} />
        </mesh>

        {/* Chest core */}
        <mesh material={mats.silver} position={[0, 1.04, 0.36]}>
          <torusGeometry args={[0.125, 0.03, 12, 36]} />
        </mesh>
        <mesh material={mats.glow} position={[0, 1.04, 0.35]} scale={[1, 1, 0.55]}>
          <sphereGeometry args={[0.08, 20, 16]} />
        </mesh>

        {/* Collar + neck */}
        <mesh material={mats.silver} position={[0, 1.48, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.205, 0.052, 12, 36]} />
        </mesh>
        <mesh material={mats.dark} position={[0, 1.52, 0]}>
          <cylinderGeometry args={[0.15, 0.18, 0.24, 24]} />
        </mesh>

        {/* Hover base */}
        <mesh material={mats.dark} position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.25, 0.055, 12, 40]} />
        </mesh>
        <mesh material={mats.glow} position={[0, 0.085, 0]} scale={[1, 0.26, 1]}>
          <sphereGeometry args={[0.2, 24, 16]} />
        </mesh>
        <mesh material={mats.glowSoft} position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.38, 0.012, 8, 64]} />
        </mesh>
        <group ref={sparks} position={[0, 0.02, 0]}>
          {[0, 1, 2].map((i) => {
            const angle = (i / 3) * Math.PI * 2
            return (
              <mesh
                key={i}
                material={mats.glow}
                position={[Math.cos(angle) * 0.38, 0, Math.sin(angle) * 0.38]}
              >
                <sphereGeometry args={[0.032, 12, 10]} />
              </mesh>
            )
          })}
        </group>

        {/* Arms */}
        <Arm side={1} rigs={rigs} mats={mats} />
        <Arm side={-1} rigs={rigs} mats={mats} />

        {/* Head */}
        <group ref={head} position={[0, HEAD_Y, 0]}>
          <mesh material={mats.body} position={[0, 0.42, 0]} scale={[1, 0.94, 0.97]}>
            <sphereGeometry args={[0.62, 56, 40]} />
          </mesh>

          {/* Glossy visor face plate */}
          <mesh material={mats.visor} position={[0, 0.4, 0.415]} scale={[0.84, 0.58, 0.42]}>
            <sphereGeometry args={[0.5, 44, 32]} />
          </mesh>

          {/* Eyes */}
          {EYE_X.map((x, i) => {
            const side: Side = i === 0 ? -1 : 1
            return (
              <group key={i} position={[x, EYE_Y, 0.585]} rotation={[0, side * 0.4, 0]}>
                <group
                  ref={(node) => {
                    eyes.current[i] = node
                  }}
                >
                  <mesh material={mats.glow} scale={[0.95, 1.12, 0.32]}>
                    <sphereGeometry args={[0.108, 28, 20]} />
                  </mesh>
                  <mesh material={mats.eye} position={[0, 0, 0.026]} scale={[0.95, 1.05, 0.5]}>
                    <sphereGeometry args={[0.058, 22, 16]} />
                  </mesh>
                </group>
              </group>
            )
          })}

          {/* Brows */}
          {BROW_SIDE.map((side, i) => (
            <mesh
              key={i}
              ref={(node) => {
                brows.current[i] = node
              }}
              material={mats.glow}
              position={[side * 0.16, 0.625, 0.53]}
              rotation={[-0.25, side * 0.3, side * 0.16]}
              scale={[1, 1, 0.6]}
            >
              <capsuleGeometry args={[0.019, 0.115, 6, 12]} />
            </mesh>
          ))}

          {/* Smile */}
          <mesh
            ref={mouth}
            material={mats.glow}
            position={[0, 0.275, 0.6]}
            rotation={[-0.2, 0, -Math.PI / 2 - (Math.PI * 0.6) / 2]}
          >
            <torusGeometry args={[0.128, 0.016, 10, 32, Math.PI * 0.6]} />
          </mesh>

          {/* Side pods */}
          {BROW_SIDE.map((side, i) => (
            <group key={i} position={[side * 0.585, 0.42, 0]}>
              <mesh material={mats.silver} scale={[0.45, 1, 1]}>
                <sphereGeometry args={[0.165, 24, 18]} />
              </mesh>
              <mesh material={mats.glowSoft} position={[side * 0.072, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[0.085, 0.026, 10, 28]} />
              </mesh>
              <mesh material={mats.glow} position={[side * 0.072, 0, 0]}>
                <sphereGeometry args={[0.05, 16, 12]} />
              </mesh>
            </group>
          ))}

          {/* Floating halo */}
          <mesh ref={halo} material={mats.glow} position={[0, 1.17, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.24, 0.021, 10, 56]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}
