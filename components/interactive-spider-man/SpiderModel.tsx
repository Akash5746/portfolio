"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame, useLoader } from "@react-three/fiber"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import * as THREE from "three"
import type { ArmPose, LegPose } from "./spider-poses"
import type { Hand, SpiderAnimationController } from "./animation-controller"

/**
 * Rigged Spider-Man GLB ("Rigged Spider-Man 3D model" by arjunpkrishna, CC BY 4.0).
 * The file ships without animation clips, so every gesture is retargeted onto its
 * skeleton: pose presets are authored in character-space axes and converted into each
 * bone's local frame through its rest world orientation, with a per-limb base correction
 * that turns the model's A-pose rest into the canonical "arms down" reference pose.
 */
const MODEL_URL = "/models/spider-man.glb"
const TARGET_HEIGHT = 2.98
/** Hip height the animation controller's root offsets were authored against */
const REFERENCE_HIP_HEIGHT = 1.44

type Side = 1 | -1

interface BoneRef {
  bone: THREE.Bone
  restLocal: THREE.Quaternion
  /** world orientation of the bone in the canonical (base-corrected) rest pose */
  qCanon: THREE.Quaternion
}

interface ArmChain {
  side: Side
  B: THREE.Quaternion
  /** extra base correction that maps the thumb's rest direction onto the canonical ±X axis */
  thumbB: THREE.Quaternion
  upper: BoneRef
  forearm: BoneRef
  hand: BoneRef
  /** index, middle, ring, pinky → 4 bones each (metacarpal + 3 phalanges) */
  fingers: BoneRef[][]
  thumb: BoneRef[]
  wristBone: THREE.Bone
  middleBone: THREE.Bone
}

interface LegChain {
  side: Side
  B: THREE.Quaternion
  thigh: BoneRef
  knee: BoneRef
  ankle: BoneRef
}

interface RigRef {
  baseScale: number
  baseOffset: THREE.Vector3
  rootScale: number
  hips: BoneRef
  spineMid: BoneRef
  spineHigh: BoneRef
  spineTop: BoneRef
  head: BoneRef
  armR: ArmChain
  armL: ArmChain
  legR: LegChain
  legL: LegChain
  headFxOffset: THREE.Vector3
}

const ARM_NAMES = {
  // +X side (screen right) → driven by pose.armR
  R: {
    upper: "Arm_029",
    forearm: "Elbow_030",
    hand: "Wrist_031",
    index: "Index_036",
    middle: "Middle_039",
    pinky: "Pinky_047",
    ring: "Ring_043",
    thumb: "Thumb_032",
  },
  // -X side (screen left) → driven by pose.armL
  L: {
    upper: "Arm_2_057",
    forearm: "Elbow_2_058",
    hand: "Wrist_2_059",
    index: "Index_2_064",
    middle: "Middle_2_068",
    pinky: "Pinky_2_076",
    ring: "Ring_2_072",
    thumb: "Thumb_2_060",
  },
} as const

const LEG_NAMES = {
  R: { thigh: "L_Leg_04", knee: "Knee_05", ankle: "Ankle_06", toe: "Toe_07" },
  L: { thigh: "R_Leg_09", knee: "Knee_2_010", ankle: "Ankle_2_011", toe: "_Toe_012" },
} as const

const SPREAD_FACTOR = [1, 0.34, -0.34, -1]
/** share of finger curl per bone: metacarpal, proximal, middle, tip */
const FINGER_CURL_SHARE = [0.3, 0.95, 0.85, 0.55]

// Reusable scratch objects (single-threaded render loop).
const _e = new THREE.Euler()
const _qa = new THREE.Quaternion()
const _qb = new THREE.Quaternion()
const _qc = new THREE.Quaternion()
const _qd = new THREE.Quaternion()
const _v1 = new THREE.Vector3()
const _v2 = new THREE.Vector3()
const WORLD_DOWN = new THREE.Vector3(0, -1, 0)
const WORLD_UP = new THREE.Vector3(0, 1, 0)

function setEuler(out: THREE.Quaternion, x: number, y: number, z: number): THREE.Quaternion {
  return out.setFromEuler(_e.set(x, y, z, "XYZ"))
}

/** Local delta = qCanon⁻¹ · delta · qCanon, applied on top of the rest rotation. */
function applyBone(ref: BoneRef, delta: THREE.Quaternion) {
  _qd.copy(ref.qCanon).invert().multiply(delta).multiply(ref.qCanon)
  ref.bone.quaternion.copy(ref.restLocal).multiply(_qd)
}

/**
 * Same as applyBone but for the top bone of a base-corrected chain.
 * Local delta = restWorld⁻¹ · delta · B · restWorld, which in canonical-rest terms is
 * qCanon⁻¹ · (B · delta) · qCanon.
 */
function applyChainTop(ref: BoneRef, B: THREE.Quaternion, delta: THREE.Quaternion) {
  _qc.copy(B).multiply(delta)
  applyBone(ref, _qc)
}

function applyScaledBone(ref: BoneRef, x: number, y: number, z: number, weight = 1) {
  setEuler(_qa, x * weight, y * weight, z * weight)
  applyBone(ref, _qa)
}

function collectChain(start: THREE.Bone): THREE.Bone[] {
  const chain: THREE.Bone[] = []
  let current: THREE.Object3D | undefined = start
  while (current && (current as THREE.Bone).isBone) {
    chain.push(current as THREE.Bone)
    const next: THREE.Object3D | undefined = current.children.find((c) => (c as THREE.Bone).isBone)
    current = next
  }
  return chain
}

function calibrate(scene: THREE.Object3D, wrapper: THREE.Group): RigRef {
  const bone = (name: string): THREE.Bone => {
    const found = scene.getObjectByName(name)
    if (!found) throw new Error(`[spider] missing bone: ${name}`)
    return found as THREE.Bone
  }
  const worldPos = (object: THREE.Object3D) => object.getWorldPosition(new THREE.Vector3())
  const worldQuat = (object: THREE.Object3D) => object.getWorldQuaternion(new THREE.Quaternion())

  // Measure the raw model, then normalize it to the stage: feet on y=0, centred, tall enough.
  wrapper.scale.setScalar(1)
  wrapper.position.set(0, 0, 0)
  wrapper.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(scene)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const baseScale = TARGET_HEIGHT / Math.max(size.y, 0.001)
  const baseOffset = new THREE.Vector3(-center.x * baseScale, -box.min.y * baseScale, -center.z * baseScale)
  wrapper.scale.setScalar(baseScale)
  wrapper.position.copy(baseOffset)
  wrapper.updateMatrixWorld(true)

  const makeRef = (b: THREE.Bone, base?: THREE.Quaternion): BoneRef => {
    const qRest = worldQuat(b)
    const qCanon = base ? base.clone().multiply(qRest) : qRest
    return { bone: b, restLocal: b.quaternion.clone(), qCanon }
  }

  const hips = makeRef(bone("Hip_01"))
  const spineMid = makeRef(bone("Spine1_014"))
  const spineHigh = makeRef(bone("Spine2_015"))
  const spineTop = makeRef(bone("Spine3_016"))
  const head = makeRef(bone("Head_017"))

  const hipHeight = worldPos(bone("Hip_01")).y
  const rootScale = THREE.MathUtils.clamp(hipHeight / REFERENCE_HIP_HEIGHT, 0.85, 1.4)

  const buildArm = (hand: Hand, side: Side): ArmChain => {
    const n = ARM_NAMES[hand]
    const upperB = bone(n.upper)
    const forearmB = bone(n.forearm)
    const handB = bone(n.hand)
    const middleB = bone(n.middle)
    const indexB = bone(n.index)
    const pinkyB = bone(n.pinky)

    const pArm = worldPos(upperB)
    const pElbow = worldPos(forearmB)
    const pWrist = worldPos(handB)
    const pMiddle = worldPos(middleB)
    const pIndex = worldPos(indexB)
    const pPinky = worldPos(pinkyB)

    // Bring the A-pose upper arm to the canonical hanging direction, then twist the
    // palm so it faces +Z like the canonical presets expect.
    const restDir = pElbow.clone().sub(pArm).normalize()
    const align = new THREE.Quaternion().setFromUnitVectors(restDir, WORLD_DOWN)
    const fingerDir = pMiddle.clone().sub(pWrist).normalize()
    const spreadDir = pIndex.clone().sub(pPinky).normalize()
    const palmNormal = new THREE.Vector3().crossVectors(fingerDir, spreadDir).multiplyScalar(side).normalize()
    const aligned = palmNormal.clone().applyQuaternion(align)
    const twistAngle = Math.atan2(-aligned.x, aligned.z)
    const twist = new THREE.Quaternion().setFromAxisAngle(WORLD_UP, twistAngle)
    const B = twist.clone().multiply(align)

    const fingers = [n.index, n.middle, n.ring, n.pinky].map((rootName) =>
      collectChain(bone(rootName)).map((b) => makeRef(b, B)),
    )

    // The thumb keeps its own base correction so the canonical presets (authored with the
    // thumb pointing sideways along ±X) behave the same on this rig's relaxed A-pose thumb.
    const armCanon = B.clone()
    const thumbBones = collectChain(bone(n.thumb))
    const pThumbBase = worldPos(thumbBones[0])
    const pThumbNext = worldPos(thumbBones[1] ?? thumbBones[0])
    const thumbRestDir = pThumbNext.clone().sub(pThumbBase).normalize().applyQuaternion(armCanon)
    const thumbTarget = new THREE.Vector3(side, 0, 0)
    const thumbB = new THREE.Quaternion().setFromUnitVectors(thumbRestDir, thumbTarget)
    const thumb = thumbBones.map((b, index) =>
      // The base bone keeps the arm-canonical reference; descendants carry thumbB as well.
      index === 0 ? makeRef(b, armCanon) : makeRef(b, thumbB.clone().multiply(armCanon)),
    )

    return {
      side,
      B,
      thumbB,
      upper: makeRef(upperB, B),
      forearm: makeRef(forearmB, B),
      hand: makeRef(handB, B),
      fingers,
      thumb,
      wristBone: handB,
      middleBone: middleB,
    }
  }

  const buildLeg = (hand: Hand, side: Side): LegChain => {
    const n = LEG_NAMES[hand]
    const thighB = bone(n.thigh)
    const kneeB = bone(n.knee)
    const ankleB = bone(n.ankle)
    const toeB = bone(n.toe)
    const pHip = worldPos(thighB)
    const pKnee = worldPos(kneeB)
    const pAnkle = worldPos(ankleB)
    const pToe = worldPos(toeB)

    const restDir = pKnee.clone().sub(pHip).normalize()
    const align = new THREE.Quaternion().setFromUnitVectors(restDir, WORLD_DOWN)
    const footDir = pToe.clone().sub(pAnkle).normalize().applyQuaternion(align)
    const twistAngle = Math.atan2(-footDir.x, footDir.z)
    const twist = new THREE.Quaternion().setFromAxisAngle(WORLD_UP, twistAngle)
    const B = twist.clone().multiply(align)

    return {
      side,
      B,
      thigh: makeRef(thighB, B),
      knee: makeRef(kneeB, B),
      ankle: makeRef(ankleB, B),
    }
  }

  const armR = buildArm("R", 1)
  const armL = buildArm("L", -1)
  const legR = buildLeg("R", 1)
  const legL = buildLeg("L", -1)

  // Approximate height of the eyes above the head joint (used to centre spidey-sense rings).
  const eyeBone = scene.getObjectByName("EyeBone2_020")
  const eyeOffset = eyeBone ? worldPos(eyeBone).y - worldPos(bone("Head_017")).y : 0.14
  const headFxOffset = new THREE.Vector3(0, eyeOffset, 0)

  return {
    baseScale,
    baseOffset,
    rootScale,
    hips,
    spineMid,
    spineHigh,
    spineTop,
    head,
    armR,
    armL,
    legR,
    legL,
    headFxOffset,
  }
}

const rigCache = new WeakMap<THREE.Object3D, RigRef>()

/* ------------------------------------------------------------------ */
/* Effect assets                                                       */
/* ------------------------------------------------------------------ */

function createShadowTexture(): THREE.CanvasTexture {
  const size = 128
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 3, size / 2, size / 2, size / 2)
    g.addColorStop(0, "rgba(0,0,0,0.62)")
    g.addColorStop(0.55, "rgba(0,0,0,0.28)")
    g.addColorStop(1, "rgba(0,0,0,0)")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function createFxAssets() {
  const web = new THREE.MeshBasicMaterial({
    color: "#f3f7ff",
    transparent: true,
    opacity: 0,
    toneMapped: false,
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
  const shadowTexture = createShadowTexture()
  const shadow = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  })
  const webCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.34, 0.035),
    new THREE.Vector3(0, -0.67, 0.02),
    new THREE.Vector3(0, -1, 0),
  ])
  const webGeometry = new THREE.TubeGeometry(webCurve, 16, 0.011, 6, false)
  const splatGeometry = new THREE.IcosahedronGeometry(1, 1)
  return { web, impact, spidey, shadow, shadowTexture, webGeometry, splatGeometry }
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function SpiderModel({
  controller,
  onReady,
}: {
  controller: SpiderAnimationController
  onReady?: () => void
}) {
  const gltf = useLoader(GLTFLoader, MODEL_URL)
  const wrapperRef = useRef<THREE.Group>(null!)
  const rigRef = useRef<RigRef | null>(null)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady

  const shadowMesh = useRef<THREE.Mesh>(null!)
  const impactMesh = useRef<THREE.Mesh>(null!)
  const webGroup = useRef<THREE.Group>(null!)
  const webLine = useRef<THREE.Mesh>(null!)
  const webSplat = useRef<THREE.Mesh>(null!)
  const spideyGroup = useRef<THREE.Group>(null!)
  const spideyRings = useRef<Array<THREE.Mesh | null>>([null, null, null])

  const fx = useMemo(createFxAssets, [])
  useEffect(() => {
    return () => {
      fx.web.dispose()
      fx.impact.dispose()
      fx.spidey.forEach((m) => m.dispose())
      fx.shadow.dispose()
      fx.shadowTexture.dispose()
      fx.webGeometry.dispose()
      fx.splatGeometry.dispose()
    }
  }, [fx])

  useEffect(() => {
    const wrapper = wrapperRef.current
    const scene = gltf.scene
    if (!wrapper || !scene) return

    scene.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      // Skinned bounds are computed from the bind pose, so the character would get culled
      // when a jump or swing lifts it away from the origin.
      mesh.frustumCulled = false
      const material = mesh.material as THREE.MeshStandardMaterial
      material.envMapIntensity = 1.15
      if (material.map) {
        material.map.anisotropy = 8
        material.map.needsUpdate = true
      }
      material.needsUpdate = true
    })

    let rig = rigCache.get(scene)
    if (!rig) {
      rig = calibrate(scene, wrapper)
      rigCache.set(scene, rig)
    }
    rigRef.current = rig
    wrapper.visible = controller.fx.appear > 0.02

    const frame = window.requestAnimationFrame(() => onReadyRef.current?.())
    return () => window.cancelAnimationFrame(frame)
  }, [gltf, controller])

  const look = useRef({ px: 0, py: 0, scroll: 0, sway: 0, follow: 1 })

  useFrame((state, delta) => {
    const rig = rigRef.current
    if (!rig) return
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const pose = controller.pose
    const fxState = controller.fx
    const reduced = controller.reducedMotion ? 0.35 : 1
    const l = look.current

    l.px = THREE.MathUtils.damp(l.px, controller.pointer.x, 4, dt)
    l.py = THREE.MathUtils.damp(l.py, controller.pointer.y, 4, dt)
    l.scroll = THREE.MathUtils.damp(l.scroll, controller.scrollLookTarget, 6, dt)
    l.sway = THREE.MathUtils.damp(l.sway, controller.dwellActive && !controller.activeClip ? 1 : 0, 2.2, dt)
    l.follow = THREE.MathUtils.damp(l.follow, controller.activeClip ? 0.3 : 1, 4, dt)

    /* ---------- root transform (jump / crouch / landing / push) ---------- */
    const s = rig.rootScale
    const breath = Math.sin(t * 1.55) * reduced
    const swayRoll = l.sway * reduced * Math.sin(t * 0.7) * 0.012
    const swayYaw = l.sway * reduced * Math.sin(t * 1.15) * 0.42

    const wrapper = wrapperRef.current
    wrapper.visible = fxState.appear > 0.02
    wrapper.position.set(
      rig.baseOffset.x + pose.root.x * s + swayRoll,
      rig.baseOffset.y + pose.root.y * s + breath * 0.006,
      rig.baseOffset.z + pose.root.z * s,
    )
    wrapper.rotation.set(pose.rootRot.x, pose.rootRot.y, pose.rootRot.z + swayRoll)
    wrapper.scale.setScalar(rig.baseScale * (0.92 + 0.08 * fxState.appear))

    /* ---------- spine chain ---------- */
    // Hip_01 carries the legs too (the rig parents the thighs under Spine_03).
    applyScaledBone(rig.hips, pose.hips.x - breath * 0.004, pose.hips.y, pose.hips.z + l.sway * reduced * Math.sin(t * 0.9) * 0.02)

    // Spine1_014 and above carry the upper body only; Spine_03 stays at rest so the
    // legs are not dragged along by spine bends.
    applyScaledBone(rig.spineMid, pose.spine.x + breath * 0.012, pose.spine.y + swayYaw * 0.18, pose.spine.z)

    const chestX = pose.chest.x + Math.sin(t * 1.55 + 0.4) * 0.01 * reduced + l.scroll * 0.05 * l.follow
    const chestY = pose.chest.y + swayYaw * 0.16
    const chestZ = pose.chest.z
    applyScaledBone(rig.spineHigh, chestX, chestY, chestZ, 0.55)

    const neckX = pose.neck.x + (l.scroll * 0.08 + l.py * 0.05) * l.follow * reduced
    const neckY = pose.neck.y + swayYaw * 0.22
    const neckZ = pose.neck.z
    setEuler(_qa, chestX * 0.45, chestY * 0.45, chestZ * 0.45)
    setEuler(_qb, neckX * 0.6, neckY * 0.6, neckZ * 0.6)
    _qa.multiply(_qb)
    applyBone(rig.spineTop, _qa)

    const headX = pose.head.x + (l.py * 0.13 + l.scroll * 0.26) * l.follow * reduced + Math.sin(t * 0.9) * 0.012 * reduced
    const headY = pose.head.y + (l.px * 0.26 + swayYaw + Math.sin(t * 0.55) * 0.025) * l.follow * reduced
    const headZ = pose.head.z - l.px * 0.05 * l.follow * reduced
    setEuler(_qa, neckX * 0.4, neckY * 0.4, neckZ * 0.4)
    setEuler(_qb, headX, headY, headZ)
    _qa.multiply(_qb)
    applyBone(rig.head, _qa)

    /* ---------- arms ---------- */
    applyArm(rig.armR, pose.armR)
    applyArm(rig.armL, pose.armL)
    applyLeg(rig.legR, pose.legR)
    applyLeg(rig.legL, pose.legL)

    /* ---------- spidey-sense rings (world space around the head) ---------- */
    const sg = spideyGroup.current
    if (sg) {
      const active = fxState.spidey > 0.001 && fxState.spidey < 0.999
      sg.visible = active
      if (active) {
        rig.head.bone.getWorldPosition(_v1)
        sg.position.set(_v1.x + rig.headFxOffset.x, _v1.y + rig.headFxOffset.y, _v1.z)
        for (let i = 0; i < 3; i++) {
          const ring = spideyRings.current[i]
          const material = fx.spidey[i]
          if (!ring) continue
          const p = THREE.MathUtils.clamp((fxState.spidey - i * 0.13) / 0.62, 0, 1)
          const visible = p > 0.001 && p < 0.999
          ring.visible = visible
          if (visible) {
            const sc = 1 + p * 1.35 + i * 0.08
            ring.scale.set(sc, sc, sc)
            material.opacity = Math.pow(1 - p, 1.8) * 0.7
          } else {
            material.opacity = 0
          }
        }
      }
    }

    /* ---------- web line + splat (anchored to the shooting hand) ---------- */
    const wg = webGroup.current
    if (wg) {
      const chain = fxState.webHand === "R" ? rig.armR : fxState.webHand === "L" ? rig.armL : null
      if (chain && fxState.webOpacity > 0.005) {
        chain.wristBone.getWorldPosition(_v1)
        chain.middleBone.getWorldPosition(_v2)
        _v2.sub(_v1)
        if (_v2.lengthSq() < 1e-6) _v2.copy(WORLD_DOWN)
        _v2.normalize()
        wg.position.copy(_v1).addScaledVector(_v2, 0.04)
        wg.quaternion.setFromUnitVectors(WORLD_DOWN, _v2)
        wg.visible = true
        if (webLine.current) webLine.current.scale.set(1, fxState.webLength, 1)
        if (webSplat.current) {
          webSplat.current.position.set(0, -fxState.webLength, 0)
          const sc = 0.13 * (0.35 + 0.65 * fxState.webSplat)
          webSplat.current.scale.set(sc, sc, sc * 0.45)
          webSplat.current.rotation.z = t * 2.4
        }
        fx.web.opacity = fxState.webOpacity
      } else {
        wg.visible = false
      }
    }

    /* ---------- impact ring ---------- */
    const im = impactMesh.current
    if (im) {
      const p = fxState.impact
      const visible = p > 0.001 && p < 0.999
      im.visible = visible
      if (visible) {
        const sc = 0.55 + p * 2.1
        im.scale.set(sc, sc, sc)
        im.position.set(pose.root.x * s, 0.012, pose.root.z * s)
        fx.impact.opacity = Math.pow(1 - p, 1.9) * 0.6
      }
    }

    /* ---------- contact shadow ---------- */
    const sh = shadowMesh.current
    if (sh) {
      const height = Math.max(0, pose.root.y)
      const sc = 1 - Math.min(0.4, height * 0.16)
      sh.position.set(pose.root.x * s, 0.004, pose.root.z * s)
      sh.scale.set(sc * 1.08, sc * 1.08, 1)
      fx.shadow.opacity = Math.max(0.12, 0.52 - height * 0.2) * fxState.appear
    }
  })

  return (
    <>
      <group ref={wrapperRef} visible={false}>
        <primitive object={gltf.scene} />
      </group>

      {/* soft contact shadow on the invisible ground */}
      <mesh ref={shadowMesh} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} material={fx.shadow}>
        <circleGeometry args={[0.64, 40]} />
      </mesh>

      {/* landing / jump impact ring */}
      <mesh
        ref={impactMesh}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        material={fx.impact}
        visible={false}
      >
        <torusGeometry args={[0.5, 0.022, 8, 56]} />
      </mesh>

      {/* web line emitted along the shooting hand */}
      <group ref={webGroup} visible={false}>
        <mesh ref={webLine} geometry={fx.webGeometry} material={fx.web} />
        <mesh ref={webSplat} geometry={fx.splatGeometry} material={fx.web} scale={[0.13, 0.13, 0.06]} />
      </group>

      {/* spidey-sense pulse rings */}
      <group ref={spideyGroup} visible={false} position={[0, 2.8, 0]}>
        {[0, 1, 2].map((i) => (
          <mesh
            key={i}
            ref={(node) => {
              spideyRings.current[i] = node
            }}
            material={fx.spidey[i]}
          >
            <torusGeometry args={[0.32, 0.0045, 8, 48]} />
          </mesh>
        ))}
      </group>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Pose → skeleton                                                     */
/* ------------------------------------------------------------------ */

function applyArm(chain: ArmChain, arm: ArmPose) {
  const side = chain.side
  setEuler(_qa, arm.shoulder.x, arm.shoulder.y * side, arm.shoulder.z * side)
  applyChainTop(chain.upper, chain.B, _qa)

  setEuler(_qa, arm.elbow.x, arm.elbow.y * side, arm.elbow.z * side)
  applyBone(chain.forearm, _qa)

  setEuler(_qa, arm.wrist.x, arm.wrist.y * side, arm.wrist.z * side)
  applyBone(chain.hand, _qa)

  const curls = [arm.fingers.index, arm.fingers.middle, arm.fingers.ring, arm.fingers.pinky]
  for (let i = 0; i < 4; i++) {
    const bones = chain.fingers[i]
    if (!bones) continue
    const c = curls[i]
    // Curl share scaled per finger chain length (metacarpal + 3 phalanges).
    const factor = 0.12 + 0.72 * c
    for (let j = 0; j < bones.length; j++) {
      const share = FINGER_CURL_SHARE[Math.min(j, FINGER_CURL_SHARE.length - 1)]
      const angle = -factor * share
      const spreadZ = j === 0 ? side * arm.spread * SPREAD_FACTOR[i] * 0.2 : 0
      setEuler(_qa, angle, 0, spreadZ)
      applyBone(bones[j], _qa)
    }
  }

  const thumb = chain.thumb
  if (thumb.length > 0) {
    // Top thumb bone: L = Qtc⁻¹ · D · thumbB · Qtc
    setEuler(_qa, arm.thumb.x, arm.thumb.y * side, arm.thumb.z * side)
    _qc.copy(_qa).multiply(chain.thumbB)
    applyBone(thumb[0], _qc)
    for (let j = 1; j < thumb.length; j++) {
      setEuler(_qa, 0, -side * arm.thumbTip * 0.36, 0)
      applyBone(thumb[j], _qa)
    }
  }
}

function applyLeg(chain: LegChain, leg: LegPose) {
  const side = chain.side
  setEuler(_qa, leg.hip.x, leg.hip.y * side, leg.hip.z * side)
  applyChainTop(chain.thigh, chain.B, _qa)

  setEuler(_qa, leg.knee, 0, 0)
  applyBone(chain.knee, _qa)

  setEuler(_qa, leg.ankle.x, leg.ankle.y * side, leg.ankle.z * side)
  applyBone(chain.ankle, _qa)
}

useLoader.preload(GLTFLoader, MODEL_URL)
