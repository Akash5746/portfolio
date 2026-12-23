"use client"

import { useEffect, useMemo, useRef, type RefObject } from "react"
import { useFrame } from "@react-three/fiber"
import { RoundedBox } from "@react-three/drei"
import * as THREE from "three"
import { createSuitTextures } from "./spider-textures"
import type { ArmPose, LegPose } from "./spider-poses"
import type { Hand, SpiderAnimationController } from "./animation-controller"

type Side = 1 | -1

interface FingerRig {
  proximal: THREE.Group
  distal: THREE.Group
}

interface ArmRig {
  shoulder: THREE.Group
  elbow: THREE.Group
  wrist: THREE.Group
  fingers: FingerRig[]
  thumb: THREE.Group
  thumbTip: THREE.Group
}

interface LegRig {
  hip: THREE.Group
  knee: THREE.Group
  ankle: THREE.Group
}

type Materials = ReturnType<typeof createMaterials>

/* Rig landmarks — kept next to the geometry so pose math stays easy to follow. */
const CHEST_Y = 0.34 // chest pivot in spine space → world 1.86
const HEAD_Y = 0.06 // head pivot in neck space → world 2.52
const HEAD_CENTER_Y = 0.26 // head mesh centre in head space → world 2.78
const EYE_BASE_X = [-0.092, 0.092]
const EYE_BASE_Y = 0.288
const EYE_BASE_Z = 0.198
const FINGER_X = [0.062, 0.021, -0.021, -0.063]
const FINGER_SCALE = [1, 1.05, 0.98, 0.86]
const SPREAD_FACTOR = [1, 0.34, -0.34, -1]

// Reusable scratch objects for the frame loop.
const tmpVec = new THREE.Vector3()
const tmpVec2 = new THREE.Vector3()
const tmpQuat = new THREE.Quaternion()

/**
 * Classic expressive lens: a rounded triangle that is wide and tall on the outer
 * side and tapers to a point toward the bridge of the nose.
 */
function lensShape(scale: number): THREE.Shape {
  const k = scale
  const shape = new THREE.Shape()
  shape.moveTo(-0.088 * k, -0.03 * k)
  shape.quadraticCurveTo(-0.012 * k, -0.08 * k, 0.058 * k, -0.058 * k)
  shape.quadraticCurveTo(0.102 * k, -0.024 * k, 0.088 * k, 0.044 * k)
  shape.quadraticCurveTo(0.03 * k, 0.082 * k, -0.024 * k, 0.058 * k)
  shape.quadraticCurveTo(-0.064 * k, 0.03 * k, -0.088 * k, -0.03 * k)
  return shape
}

function createMaterials(textures: ReturnType<typeof createSuitTextures>) {
  // MeshStandardMaterial keeps the fragment shader light: the stretch-fabric sheen
  // comes from the painted textures plus the studio environment reflections.
  const suit = (map: THREE.Texture, overrides: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.48,
      metalness: 0.08,
      envMapIntensity: 1.0,
      ...overrides,
    })

  const redHead = suit(textures.head, { roughness: 0.42 })
  const redTorso = suit(textures.torso, { roughness: 0.42 })
  const blue = suit(textures.blueLimb, { roughness: 0.5 })
  const redLimb = suit(textures.redLimb, { roughness: 0.44 })
  const redPlain = suit(textures.redPlain, { roughness: 0.46 })
  const black = new THREE.MeshStandardMaterial({
    color: "#07070c",
    roughness: 0.3,
    metalness: 0.25,
    envMapIntensity: 1.2,
    side: THREE.DoubleSide,
  })
  const lens = new THREE.MeshStandardMaterial({
    color: "#f4f8ff",
    emissive: "#bcd8ff",
    emissiveIntensity: 1.0,
    roughness: 0.16,
    metalness: 0.05,
    envMapIntensity: 1.7,
    side: THREE.DoubleSide,
  })
  const web = new THREE.MeshBasicMaterial({
    color: "#f3f8ff",
    transparent: true,
    opacity: 0,
    toneMapped: false,
    depthWrite: false,
  })
  const shadow = new THREE.MeshBasicMaterial({
    map: textures.shadow,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  })
  const impact = new THREE.MeshBasicMaterial({
    color: "#dcefff",
    transparent: true,
    opacity: 0,
    toneMapped: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  })
  const spidey = [0, 1, 2].map(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#e8f3ff",
        transparent: true,
        opacity: 0,
        toneMapped: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
  )
  return { redHead, redTorso, blue, redLimb, redPlain, black, lens, web, shadow, impact, spidey }
}

/* ------------------------------------------------------------------ */
/* Arm                                                                 */
/* ------------------------------------------------------------------ */

function SpiderArm({
  side,
  rigs,
  mats,
}: {
  side: Side
  rigs: RefObject<Partial<Record<Hand, ArmRig>>>
  mats: Materials
}) {
  const shoulder = useRef<THREE.Group>(null!)
  const elbow = useRef<THREE.Group>(null!)
  const wrist = useRef<THREE.Group>(null!)
  const thumb = useRef<THREE.Group>(null!)
  const thumbTip = useRef<THREE.Group>(null!)
  const fingerProx = useRef<Array<THREE.Group | null>>([null, null, null, null])
  const fingerDist = useRef<Array<THREE.Group | null>>([null, null, null, null])

  useEffect(() => {
    rigs.current[side === 1 ? "R" : "L"] = {
      shoulder: shoulder.current,
      elbow: elbow.current,
      wrist: wrist.current,
      thumb: thumb.current,
      thumbTip: thumbTip.current,
      fingers: fingerProx.current.map((proximal, i) => ({
        proximal: proximal as THREE.Group,
        distal: fingerDist.current[i] as THREE.Group,
      })),
    }
  }, [rigs, side])

  return (
    <group ref={shoulder} position={[side * 0.43, 0.48, 0]}>
      {/* deltoid */}
      <mesh material={mats.redLimb} scale={[1, 0.96, 0.94]}>
        <sphereGeometry args={[0.156, 32, 24]} />
      </mesh>

      {/* upper arm (blue suit) */}
      <mesh material={mats.blue} position={[0, -0.29, 0]}>
        <capsuleGeometry args={[0.092, 0.33, 8, 20]} />
      </mesh>

      <group ref={elbow} position={[0, -0.52, 0]}>
        <mesh material={mats.blue}>
          <sphereGeometry args={[0.086, 24, 18]} />
        </mesh>
        <mesh material={mats.blue} position={[0, -0.235, 0]}>
          <capsuleGeometry args={[0.086, 0.3, 8, 20]} />
        </mesh>

        {/* red glove cuff */}
        <mesh material={mats.redLimb} position={[0, -0.4, 0]}>
          <cylinderGeometry args={[0.095, 0.103, 0.13, 24]} />
        </mesh>

        <group ref={wrist} position={[0, -0.46, 0]}>
          {/* palm */}
          <RoundedBox
            args={[0.176, 0.195, 0.09]}
            radius={0.039}
            smoothness={4}
            material={mats.redPlain}
            position={[0, -0.102, 0]}
          />

          {/* four articulated fingers */}
          {FINGER_X.map((x, i) => (
            <group
              key={i}
              ref={(node) => {
                fingerProx.current[i] = node
              }}
              position={[side * x, -0.196, 0]}
            >
<mesh
                material={mats.redPlain}
                position={[0, -0.054 * FINGER_SCALE[i], 0]}
                scale={[1, FINGER_SCALE[i], 1]}
              >
                <capsuleGeometry args={[0.025, 0.062, 6, 12]} />
              </mesh>
              <group
                ref={(node) => {
                  fingerDist.current[i] = node
                }}
                position={[0, -0.112 * FINGER_SCALE[i], 0]}
              >
                <mesh
                  material={mats.redPlain}
                  position={[0, -0.047 * FINGER_SCALE[i], 0]}
                  scale={[1, FINGER_SCALE[i], 1]}
                >
                  <capsuleGeometry args={[0.022, 0.052, 6, 12]} />
                </mesh>
              </group>
            </group>
          ))}

          {/* two-segment thumb */}
          <group ref={thumb} position={[side * 0.092, -0.05, 0.015]}>
            <mesh
              material={mats.redPlain}
              position={[side * 0.05, 0, 0]}
              rotation={[0, 0, (side * Math.PI) / 2]}
            >
              <capsuleGeometry args={[0.027, 0.06, 6, 12]} />
            </mesh>
            <group ref={thumbTip} position={[side * 0.105, 0, 0]}>
              <mesh
                material={mats.redPlain}
                position={[side * 0.04, 0, 0]}
                rotation={[0, 0, (side * Math.PI) / 2]}
              >
                <capsuleGeometry args={[0.024, 0.048, 6, 12]} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* Leg                                                                 */
/* ------------------------------------------------------------------ */

function SpiderLeg({
  side,
  rigs,
  mats,
}: {
  side: Side
  rigs: RefObject<Partial<Record<Hand, LegRig>>>
  mats: Materials
}) {
  const hip = useRef<THREE.Group>(null!)
  const knee = useRef<THREE.Group>(null!)
  const ankle = useRef<THREE.Group>(null!)

  useEffect(() => {
    rigs.current[side === 1 ? "R" : "L"] = {
      hip: hip.current,
      knee: knee.current,
      ankle: ankle.current,
    }
  }, [rigs, side])

  return (
    <group ref={hip} position={[side * 0.155, -0.04, 0]}>
      {/* thigh */}
      <mesh material={mats.blue} position={[0, -0.34, 0]}>
        <capsuleGeometry args={[0.132, 0.42, 8, 24]} />
      </mesh>

      <group ref={knee} position={[0, -0.68, 0]}>
        <mesh material={mats.blue}>
          <sphereGeometry args={[0.116, 24, 18]} />
        </mesh>
        {/* shin */}
        <mesh material={mats.blue} position={[0, -0.3, 0]}>
          <capsuleGeometry args={[0.104, 0.36, 8, 24]} />
        </mesh>
        {/* red boot shaft */}
        <mesh material={mats.redLimb} position={[0, -0.44, 0]}>
          <cylinderGeometry args={[0.112, 0.123, 0.3, 28]} />
        </mesh>
        <mesh material={mats.redLimb} position={[0, -0.292, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.113, 0.02, 10, 28]} />
        </mesh>

        <group ref={ankle} position={[0, -0.62, 0]}>
          <mesh material={mats.redLimb}>
            <sphereGeometry args={[0.102, 20, 16]} />
          </mesh>
          <RoundedBox
            args={[0.19, 0.125, 0.4]}
            radius={0.055}
            smoothness={4}
            material={mats.redLimb}
            position={[0, -0.058, 0.1]}
          />
          <mesh material={mats.black} position={[0, -0.106, 0.1]} scale={[1, 1, 1]}>
            <boxGeometry args={[0.184, 0.03, 0.4]} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* Pose application                                                    */
/* ------------------------------------------------------------------ */

function applyArm(rig: ArmRig, side: Side, arm: ArmPose) {
  rig.shoulder.rotation.set(arm.shoulder.x, arm.shoulder.y * side, arm.shoulder.z * side)
  rig.elbow.rotation.set(arm.elbow.x, arm.elbow.y * side, arm.elbow.z * side)
  rig.wrist.rotation.set(arm.wrist.x, arm.wrist.y * side, arm.wrist.z * side)

  const curls = [arm.fingers.index, arm.fingers.middle, arm.fingers.ring, arm.fingers.pinky]
  for (let i = 0; i < rig.fingers.length; i++) {
    const curl = curls[i]
    const finger = rig.fingers[i]
    finger.proximal.rotation.x = -(0.1 + 1.32 * curl)
    finger.proximal.rotation.z = side * arm.spread * SPREAD_FACTOR[i] * 0.2
    finger.distal.rotation.x = -(0.16 + 1.5 * curl)
  }

  rig.thumb.rotation.set(arm.thumb.x, arm.thumb.y * side, arm.thumb.z * side)
  rig.thumbTip.rotation.y = -side * arm.thumbTip
}

function applyLeg(rig: LegRig, side: Side, leg: LegPose) {
  rig.hip.rotation.set(leg.hip.x, leg.hip.y * side, leg.hip.z * side)
  rig.knee.rotation.x = leg.knee
  rig.ankle.rotation.set(leg.ankle.x, leg.ankle.y * side, leg.ankle.z * side)
}

/* ------------------------------------------------------------------ */
/* Rig                                                                 */
/* ------------------------------------------------------------------ */

export default function SpiderRig({ controller }: { controller: SpiderAnimationController }) {
  const textures = useMemo(createSuitTextures, [])
  const mats = useMemo(() => createMaterials(textures), [textures])

  const geos = useMemo(() => {
    const lens = new THREE.ExtrudeGeometry(lensShape(0.92), {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.012,
      bevelSegments: 4,
      curveSegments: 18,
    })
    const rim = new THREE.ExtrudeGeometry(lensShape(1.04), {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 14,
    })
    const torsoPoints = [
      new THREE.Vector2(0.235, -0.34),
      new THREE.Vector2(0.25, -0.24),
      new THREE.Vector2(0.298, -0.1),
      new THREE.Vector2(0.36, 0.05),
      new THREE.Vector2(0.415, 0.2),
      new THREE.Vector2(0.445, 0.33),
      new THREE.Vector2(0.42, 0.44),
      new THREE.Vector2(0.33, 0.52),
      new THREE.Vector2(0.22, 0.58),
      new THREE.Vector2(0.155, 0.615),
    ]
    const torso = new THREE.LatheGeometry(torsoPoints, 72, Math.PI, Math.PI * 2)
    const webCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.34, 0.035),
      new THREE.Vector3(0, -0.67, 0.02),
      new THREE.Vector3(0, -1, 0),
    ])
    const web = new THREE.TubeGeometry(webCurve, 16, 0.011, 6, false)
    const splat = new THREE.IcosahedronGeometry(1, 1)
    return { lens, rim, torso, web, splat }
  }, [])

  useEffect(() => {
    return () => {
      Object.values(mats).flat().forEach((material) => {
        if (material instanceof THREE.Material) material.dispose()
      })
      Object.values(textures).forEach((texture) => texture.dispose())
      geos.lens.dispose()
      geos.rim.dispose()
      geos.torso.dispose()
      geos.web.dispose()
      geos.splat.dispose()
    }
  }, [mats, textures, geos])

  const root = useRef<THREE.Group>(null!)
  const hips = useRef<THREE.Group>(null!)
  const spine = useRef<THREE.Group>(null!)
  const chest = useRef<THREE.Group>(null!)
  const neck = useRef<THREE.Group>(null!)
  const head = useRef<THREE.Group>(null!)
  const eyes = useRef<Array<THREE.Group | null>>([null, null])
  const spideyGroup = useRef<THREE.Group>(null!)
  const spideyRings = useRef<Array<THREE.Mesh | null>>([null, null, null])
  const shadowMesh = useRef<THREE.Mesh>(null!)
  const impactMesh = useRef<THREE.Mesh>(null!)
  const webGroup = useRef<THREE.Group>(null!)
  const webLine = useRef<THREE.Mesh>(null!)
  const webSplat = useRef<THREE.Mesh>(null!)
  const armRigs = useRef<Partial<Record<Hand, ArmRig>>>({})
  const legRigs = useRef<Partial<Record<Hand, LegRig>>>({})

  const look = useRef({
    px: 0,
    py: 0,
    scroll: 0,
    sway: 0,
    follow: 1,
    blinkStart: -10,
    blinkNext: 1.6,
  })

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const pose = controller.pose
    const fx = controller.fx
    const reduced = controller.reducedMotion ? 0.35 : 1
    const l = look.current

    l.px = THREE.MathUtils.damp(l.px, controller.pointer.x, 4, dt)
    l.py = THREE.MathUtils.damp(l.py, controller.pointer.y, 4, dt)
    l.scroll = THREE.MathUtils.damp(l.scroll, controller.scrollLookTarget, 6, dt)
    l.sway = THREE.MathUtils.damp(l.sway, controller.dwellActive && !controller.activeClip ? 1 : 0, 2.2, dt)
    l.follow = THREE.MathUtils.damp(l.follow, controller.activeClip ? 0.3 : 1, 4, dt)

    /* ---------- root, spine chain, breathing ---------- */
    const breath = Math.sin(t * 1.55) * reduced
    const swayYaw = l.sway * reduced * Math.sin(t * 1.15) * 0.42
    const swayRoll = l.sway * reduced * Math.sin(t * 0.7) * 0.012

    const r = root.current
    r.visible = fx.appear > 0.02
    r.scale.setScalar(0.92 + 0.08 * fx.appear)
    r.position.set(pose.root.x + swayRoll, pose.root.y + breath * 0.006, pose.root.z)
    r.rotation.set(pose.rootRot.x, pose.rootRot.y, pose.rootRot.z + swayRoll)

    hips.current.rotation.set(
      pose.hips.x - breath * 0.004,
      pose.hips.y,
      pose.hips.z + l.sway * reduced * Math.sin(t * 0.9) * 0.02,
    )
    spine.current.rotation.set(
      pose.spine.x + breath * 0.012,
      pose.spine.y + swayYaw * 0.18,
      pose.spine.z,
    )
    chest.current.rotation.set(
      pose.chest.x + Math.sin(t * 1.55 + 0.4) * 0.01 * reduced + l.scroll * 0.05 * l.follow,
      pose.chest.y + swayYaw * 0.16,
      pose.chest.z,
    )

    const headX =
      pose.head.x + (l.py * 0.13 + l.scroll * 0.26) * l.follow * reduced + Math.sin(t * 0.9) * 0.012 * reduced
    const headY =
      pose.head.y + (l.px * 0.26 + swayYaw + Math.sin(t * 0.55) * 0.025) * l.follow * reduced
    const headZ = pose.head.z - l.px * 0.05 * l.follow * reduced
    neck.current.rotation.set(
      pose.neck.x + (l.scroll * 0.08 + l.py * 0.05) * l.follow * reduced,
      pose.neck.y + swayYaw * 0.22,
      pose.neck.z,
    )
    head.current.rotation.set(headX, headY, headZ)
    head.current.position.y = HEAD_Y + Math.sin(t * 1.55 + 1.1) * 0.004 * reduced

    /* ---------- expressive eye lenses ---------- */
    if (t > l.blinkNext) {
      l.blinkStart = t
      l.blinkNext = t + 2.2 + Math.random() * 3.4
    }
    const bp = (t - l.blinkStart) / 0.16
    let blink = 1
    if (bp >= 0 && bp < 1) {
      const c = bp < 0.4 ? bp / 0.4 : 1 - (bp - 0.4) / 0.6
      blink = 1 - 0.94 * (c * c * (3 - 2 * c))
    }
    for (let i = 0; i < 2; i++) {
      const eye = eyes.current[i]
      if (!eye) continue
      const side = i === 0 ? -1 : 1
      const e = i === 0 ? pose.eyeL : pose.eyeR
      const gazeX = (l.px * 0.022 + e.px) * l.follow * reduced
      const gazeY = (-l.py * 0.016 - l.scroll * 0.032 + e.py) * l.follow * reduced
      eye.position.set(EYE_BASE_X[i] + gazeX, EYE_BASE_Y + gazeY, EYE_BASE_Z)
      eye.rotation.set(l.scroll * 0.08, side * 0.28, side * (0.1 + e.tilt))
      eye.scale.set(Math.max(e.sx, 0.2), Math.max(e.sy * blink, 0.04), 1)
    }
    mats.lens.emissiveIntensity = 0.55 + pose.eyeGlow * 0.8 + Math.sin(t * 2.2) * 0.06

    /* ---------- arms & legs ---------- */
    if (armRigs.current.R) applyArm(armRigs.current.R, 1, pose.armR)
    if (armRigs.current.L) applyArm(armRigs.current.L, -1, pose.armL)
    if (legRigs.current.R) applyLeg(legRigs.current.R, 1, pose.legR)
    if (legRigs.current.L) applyLeg(legRigs.current.L, -1, pose.legL)

    /* ---------- spidey-sense rings ---------- */
    const sg = spideyGroup.current
    if (sg) {
      const active = fx.spidey > 0.001 && fx.spidey < 0.999
      sg.visible = active
      if (active) {
        head.current.getWorldQuaternion(tmpQuat)
        sg.quaternion.copy(tmpQuat).invert()
        for (let i = 0; i < 3; i++) {
          const ring = spideyRings.current[i]
          const material = mats.spidey[i]
          if (!ring) continue
          const p = THREE.MathUtils.clamp((fx.spidey - i * 0.13) / 0.62, 0, 1)
          const visible = p > 0.001 && p < 0.999
          ring.visible = visible
          if (visible) {
            const s = 1 + p * 1.35 + i * 0.08
            ring.scale.set(s, s, s)
            material.opacity = Math.pow(1 - p, 1.8) * 0.7
          } else {
            material.opacity = 0
          }
        }
      }
    }

    /* ---------- web line + splat ---------- */
    const wg = webGroup.current
    if (wg) {
      const handRig = fx.webHand ? armRigs.current[fx.webHand] : undefined
      if (handRig && fx.webOpacity > 0.005) {
        handRig.wrist.getWorldPosition(tmpVec)
        handRig.wrist.getWorldQuaternion(tmpQuat)
        tmpVec2.set(0, -0.04, 0).applyQuaternion(tmpQuat)
        wg.position.copy(tmpVec).add(tmpVec2)
        wg.quaternion.copy(tmpQuat)
        wg.visible = true
        if (webLine.current) webLine.current.scale.set(1, fx.webLength, 1)
        if (webSplat.current) {
          webSplat.current.position.set(0, -fx.webLength, 0)
          const s = 0.13 * (0.35 + 0.65 * fx.webSplat)
          webSplat.current.scale.set(s, s, s * 0.45)
          webSplat.current.rotation.z = t * 2.4
        }
        mats.web.opacity = fx.webOpacity
      } else {
        wg.visible = false
      }
    }

    /* ---------- landing / jump impact ring ---------- */
    const im = impactMesh.current
    if (im) {
      const p = fx.impact
      const visible = p > 0.001 && p < 0.999
      im.visible = visible
      if (visible) {
        const s = 0.55 + p * 2.1
        im.scale.set(s, s, s)
        im.position.set(pose.root.x, 0.012, pose.root.z)
        mats.impact.opacity = Math.pow(1 - p, 1.9) * 0.6
      }
    }

    /* ---------- soft contact shadow ---------- */
    const sh = shadowMesh.current
    if (sh) {
      const height = Math.max(0, pose.root.y)
      const s = 1 - Math.min(0.4, height * 0.16)
      sh.position.set(pose.root.x, 0.004, pose.root.z)
      sh.scale.set(s, s, 1)
      mats.shadow.opacity = Math.max(0.12, 0.52 - height * 0.2) * fx.appear
    }
  })

  return (
    <>
      <group ref={root} position={[0, 0, 0]} visible={false}>
        <group ref={hips} position={[0, 1.44, 0]}>
          {/* pelvis + belt */}
          <mesh material={mats.blue} position={[0, 0.03, 0]} scale={[1, 0.8, 0.78]}>
            <sphereGeometry args={[0.27, 36, 28]} />
          </mesh>
          <mesh material={mats.redLimb} position={[0, 0.165, 0]} scale={[1, 1, 0.8]}>
            <cylinderGeometry args={[0.262, 0.268, 0.075, 36]} />
          </mesh>

          <SpiderLeg side={1} rigs={legRigs} mats={mats} />
          <SpiderLeg side={-1} rigs={legRigs} mats={mats} />

          <group ref={spine} position={[0, 0.08, 0]}>
            <group ref={chest} position={[0, CHEST_Y, 0]}>
              {/* torso: web-patterned red panels over a blue under-suit */}
              <mesh geometry={geos.torso} material={mats.redTorso} scale={[1, 1, 0.66]} />

              <group ref={neck} position={[0, 0.6, 0]}>
                <mesh material={mats.redLimb} position={[0, 0.015, 0]}>
                  <cylinderGeometry args={[0.108, 0.122, 0.15, 24]} />
                </mesh>

                <group ref={head} position={[0, HEAD_Y, 0]}>
                  <mesh material={mats.redHead} position={[0, HEAD_CENTER_Y, 0]} scale={[0.95, 1.08, 1]}>
                    <sphereGeometry args={[0.23, 64, 48, -Math.PI / 2]} />
                  </mesh>

                  {/* white expressive lenses with black rims */}
                  {[-1, 1].map((side) => (
                    <group
                      key={side}
                      ref={(node) => {
                        eyes.current[side === -1 ? 0 : 1] = node
                      }}
                      position={[side * 0.082, EYE_BASE_Y, EYE_BASE_Z]}
                    >
                      <group scale={[side, 1, 1]}>
                        <mesh geometry={geos.rim} material={mats.black} position={[0, 0, -0.016]} />
                        <mesh geometry={geos.lens} material={mats.lens} position={[0, 0, 0.004]} />
                      </group>
                    </group>
                  ))}

                  {/* spidey-sense pulse rings */}
                  <group ref={spideyGroup} position={[0, EYE_BASE_Y, 0.02]} visible={false}>
                    {[0, 1, 2].map((i) => (
                      <mesh
                        key={i}
                        ref={(node) => {
                          spideyRings.current[i] = node
                        }}
                        material={mats.spidey[i]}
                      >
                        <torusGeometry args={[0.32, 0.0045, 8, 48]} />
                      </mesh>
                    ))}
                  </group>
                </group>
              </group>

              <SpiderArm side={1} rigs={armRigs} mats={mats} />
              <SpiderArm side={-1} rigs={armRigs} mats={mats} />
            </group>
          </group>
        </group>
      </group>

      {/* soft shadow on the invisible ground */}
      <mesh ref={shadowMesh} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} material={mats.shadow}>
        <circleGeometry args={[0.62, 40]} />
      </mesh>

      {/* landing / jump impact ring */}
      <mesh
        ref={impactMesh}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        material={mats.impact}
        visible={false}
      >
        <torusGeometry args={[0.5, 0.022, 8, 56]} />
      </mesh>

      {/* web line emitted from the shooting hand */}
      <group ref={webGroup} visible={false}>
        <mesh ref={webLine} geometry={geos.web} material={mats.web} />
        <mesh ref={webSplat} geometry={geos.splat} material={mats.web} scale={[0.13, 0.13, 0.06]} />
      </group>
    </>
  )
}
