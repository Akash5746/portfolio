import gsap from "gsap"
import {
  ARM_CURIOUS,
  ARM_GLOVE_TUG,
  ARM_HERO_HIP,
  ARM_LEAP,
  ARM_PLANT,
  ARM_POINT,
  ARM_PRESENT,
  ARM_RELAXED,
  ARM_SIT_REST,
  ARM_SIT_SUPPORT,
  ARM_STARTLE,
  ARM_STRETCH,
  ARM_TEMPLE,
  ARM_THUMBS_UP,
  ARM_TRAIL,
  ARM_WAVE,
  ARM_WEB_GRAB,
  ARM_WEB_SHOOT,
  ARM_WINDUP,
  EYE_ALERT,
  EYE_FOCUSED,
  EYE_HAPPY,
  EYE_NEUTRAL,
  EYE_SLEEPY,
  EYE_SURPRISED,
  LEG_CROUCH,
  LEG_DANGLE,
  LEG_FRONT_PLANT,
  LEG_HALF_CROUCH,
  LEG_JUMP_TUCK,
  LEG_KNEEL,
  LEG_SIT_EXTENDED,
  LEG_SIT_KNEE_UP,
  LEG_STANCE,
  createIdlePose,
  tweenPartial,
  tweenToIdle,
  v3,
  type FullPose,
} from "./spider-poses"

export type Hand = "L" | "R"

export type ClipName =
  | "landing"
  | "wave"
  | "point"
  | "webShoot"
  | "thumbsUp"
  | "lookAround"
  | "curious"
  | "gloveAdjust"
  | "stretch"
  | "spideySense"
  | "surprise"
  | "heroPose"
  | "crouchJump"
  | "swing"
  | "hang"
  | "sit"

export interface FxState {
  appear: number
  webHand: Hand | null
  webLength: number
  webOpacity: number
  webSplat: number
  /** 0 → 1 progress of the spidey-sense ring pulse */
  spidey: number
  /** 0 → 1 progress of a ground impact ring */
  impact: number
}

export interface ControllerOptions {
  onSay?: (text: string, durationMs?: number) => void
  reducedMotion?: boolean
}

interface ClipContext {
  pose: FullPose
  fx: FxState
  hand: Hand
  line?: string
  say: (text: string, durationMs?: number) => void
}

interface ClipDef {
  priority: number
  fixedHand?: Hand
  build: (tl: gsap.core.Timeline, ctx: ClipContext) => void
}

interface SectionScript {
  clip: ClipName
  hand: Hand
  line: string
}

/**
 * Every page section gets its own gesture and spoken note. Hands alternate down the page
 * (Home L → About R → Experience L → Projects R → Skills L → Education R → Contact L).
 */
export const SECTION_SCRIPTS: Record<string, SectionScript> = {
  home: { clip: "wave", hand: "L", line: "Welcome to my portfolio!" },
  about: { clip: "curious", hand: "R", line: "A little about me!" },
  experience: { clip: "point", hand: "L", line: "Check out my journey!" },
  projects: { clip: "webShoot", hand: "R", line: "Thwip! Check out my work!" },
  skills: { clip: "thumbsUp", hand: "L", line: "Confident in these skills!" },
  education: { clip: "point", hand: "R", line: "My education & certifications!" },
  contact: { clip: "wave", hand: "L", line: "Let's connect!" },
}

export const GREETING_LINE = "Hey! Welcome to my portfolio!"
export const OBSERVED_SECTIONS = [
  "home",
  "about",
  "experience",
  "projects",
  "skills",
  "education",
  "contact",
] as const

const RANDOM_POOL: Array<{ clip: ClipName; weight: number }> = [
  { clip: "lookAround", weight: 3 },
  { clip: "curious", weight: 3 },
  { clip: "gloveAdjust", weight: 3 },
  { clip: "heroPose", weight: 2 },
  { clip: "spideySense", weight: 2 },
  { clip: "stretch", weight: 2 },
  { clip: "crouchJump", weight: 2 },
  { clip: "swing", weight: 1 },
  { clip: "hang", weight: 1 },
  { clip: "sit", weight: 1 },
]

/* ------------------------------------------------------------------ */
/* Clip helpers                                                        */
/* ------------------------------------------------------------------ */

function armKey(hand: Hand): "armL" | "armR" {
  return hand === "L" ? "armL" : "armR"
}

/** Keeps the hand that is not gesturing relaxed at the side (strict one-hand rule). */
function relaxOther(tl: gsap.core.Timeline, ctx: ClipContext, at = 0, duration = 0.28) {
  const other = ctx.hand === "L" ? "armR" : "armL"
  tweenPartial(tl, ctx.pose[other], ARM_RELAXED, duration, "power2.out", at)
}

function gestureArm(
  tl: gsap.core.Timeline,
  ctx: ClipContext,
  arm: typeof ARM_WAVE,
  at: number,
  duration: number,
  ease = "back.out(1.7)",
) {
  tweenPartial(tl, ctx.pose[armKey(ctx.hand)], arm, duration, ease, at)
}

function fireWeb(
  tl: gsap.core.Timeline,
  fx: FxState,
  hand: Hand,
  at: number,
  length: number,
  hold: number,
) {
  tl.set(fx, { webHand: hand }, at)
  tl.fromTo(fx, { webLength: 0.08 }, { webLength: length, duration: 0.16, ease: "power4.out" }, at)
  tl.fromTo(fx, { webOpacity: 0 }, { webOpacity: 1, duration: 0.06 }, at)
  tl.fromTo(fx, { webSplat: 0.1 }, { webSplat: 1, duration: 0.2, ease: "back.out(2.6)" }, at + 0.12)
  tl.to(fx, { webOpacity: 0, duration: 0.3, ease: "power1.in" }, at + 0.16 + hold)
  tl.set(fx, { webHand: null }, at + 0.16 + hold + 0.32)
}

function impactRing(tl: gsap.core.Timeline, fx: FxState, at: number) {
  tl.set(fx, { impact: 0 }, at)
  tl.to(fx, { impact: 1, duration: 0.58, ease: "power2.out" }, at)
}

function waveOscillation(
  tl: gsap.core.Timeline,
  ctx: ClipContext,
  start: number,
  cycles: number,
  period = 0.24,
) {
  const arm = ctx.pose[armKey(ctx.hand)]
  const opts = { duration: period, ease: "sine.inOut", yoyo: true, repeat: cycles - 1 }
  tl.to(arm.elbow, { z: 0.7, ...opts }, start)
  tl.to(arm.wrist, { z: 0.26, ...opts }, start)
  tl.to(arm.shoulder, { z: 2.38, ...opts }, start)
  return start + period * cycles
}

/* ------------------------------------------------------------------ */
/* Clip definitions                                                     */
/* ------------------------------------------------------------------ */

const CLIPS: Record<ClipName, ClipDef> = {
  /* First visit: drop in from above, one-knee superhero landing, stand, smile, wave. */
  landing: {
    priority: 100,
    fixedHand: "L",
    build(tl, ctx) {
      const { pose, fx } = ctx
      tl.set(fx, { appear: 1 }, 0)

      // Falling in from above the frame; left hand reaches for the ground.
      tl.set(pose.root, { x: 0.4, y: 3.5, z: 0.5 }, 0)
      tl.set(pose.rootRot, { x: -0.3, y: 0.22, z: 0.08 }, 0)
      tweenPartial(
        tl,
        pose,
        {
          hips: v3(0.22, 0, 0),
          spine: v3(0.18, 0, 0.05),
          chest: v3(0.14, 0, 0),
          neck: v3(-0.08, 0, 0),
          head: v3(0.32, 0, 0),
          legL: LEG_JUMP_TUCK,
          legR: { ...LEG_JUMP_TUCK, hip: v3(-0.55, 0.06, 0.2), knee: 1.15 },
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 1.0,
        },
        0.001,
        "none",
        0,
      )
      tweenPartial(
        tl,
        pose.armL,
        {
          shoulder: v3(-0.35, 0.1, 0.9),
          elbow: v3(-0.25, 0, 0.15),
          wrist: v3(-0.2, -0.3, 0.1),
          fingers: { index: 0.2, middle: 0.22, ring: 0.24, pinky: 0.26 },
          spread: 0.35,
          thumb: v3(0.1, -0.25, -0.5),
          thumbTip: 0.4,
        },
        0.001,
        "none",
        0,
      )
      tweenPartial(tl, pose.armR, ARM_TRAIL, 0.001, "none", 0)

      tl.to(pose.root, { x: 0, z: 0.02, duration: 0.42, ease: "power2.in" }, 0)
      tl.to(pose.root, { y: 0.5, duration: 0.42, ease: "power2.in" }, 0)
      tl.to(pose.rootRot, { x: 0.06, duration: 0.42, ease: "power2.in" }, 0)

      // Impact at 0.42s: one knee down, left hand planted, right arm trailing wide.
      const hit = 0.42
      tweenPartial(
        tl,
        pose,
        {
          root: { x: 0, y: -0.6, z: 0.06 },
          rootRot: v3(0.04, 0, 0),
          hips: v3(0.22, 0, 0),
          spine: v3(0.44, 0.05, 0.08),
          chest: v3(0.22, 0, 0),
          neck: v3(-0.2, 0, 0),
          head: v3(-0.32, 0.06, 0),
          legL: LEG_KNEEL,
          legR: LEG_FRONT_PLANT,
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 1.0,
        },
        0.1,
        "power4.out",
        hit,
      )
      tweenPartial(tl, pose.armL, ARM_PLANT, 0.1, "power4.out", hit)
      tweenPartial(
        tl,
        pose.armR,
        {
          shoulder: v3(0.42, 0.2, 0.6),
          elbow: v3(-0.55, 0, 0.25),
          wrist: v3(0, -0.8, 0.1),
          fingers: { index: 0.3, middle: 0.33, ring: 0.36, pinky: 0.4 },
          spread: 0.2,
          thumb: v3(0.12, -0.3, -0.7),
          thumbTip: 0.5,
        },
        0.14,
        "power3.out",
        hit,
      )
      tl.to(pose.root, { y: -0.55, duration: 0.15, ease: "power2.out", yoyo: true, repeat: 1 }, hit + 0.1)
      impactRing(tl, fx, hit)

      // Stand up, smile, then wave hello with the right hand.
      const up = hit + 0.5
      tweenToIdle(tl, pose, up, 0.55, "power3.out")
      tweenPartial(
        tl,
        pose,
        {
          spine: v3(-0.02, 0, 0),
          chest: v3(-0.04, 0, 0),
          head: v3(-0.04, 0, 0.05),
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 1.12,
        },
        0.3,
        "power2.out",
        up + 0.42,
      )

      const wave = up + 0.68
      const waveCtx: ClipContext = { ...ctx, hand: "R" }
      tweenPartial(tl, pose.armR, ARM_WAVE, 0.34, "back.out(1.7)", wave)
      tweenPartial(
        tl,
        pose,
        { chest: v3(-0.03, 0.08, 0), head: v3(-0.05, 0.04, -0.09) },
        0.34,
        "power2.out",
        wave,
      )
      tl.call(
        () => {
          if (ctx.line) ctx.say(ctx.line, 5000)
        },
        undefined,
        wave + 0.08,
      )
      const waveEnd = waveOscillation(tl, waveCtx, wave + 0.36, 6)
      tweenToIdle(tl, pose, waveEnd, 0.55, "power2.inOut")
    },
  },

  /* One-handed friendly wave (contact section or idle). */
  wave: {
    priority: 50,
    build(tl, ctx) {
      const { pose } = ctx
      const dir = ctx.hand === "L" ? 1 : -1
      relaxOther(tl, ctx, 0, 0.28)
      tweenPartial(
        tl,
        pose,
        {
          chest: v3(0.0, dir * 0.08, 0),
          head: v3(-0.05, dir * 0.04, dir * -0.09),
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 1.08,
        },
        0.3,
        "power2.out",
        0.04,
      )
      gestureArm(tl, ctx, ARM_WAVE, 0.02, 0.32, "back.out(1.7)")
      tl.call(
        () => {
          if (ctx.line) ctx.say(ctx.line, 4200)
        },
        undefined,
        0.3,
      )
      const waveEnd = waveOscillation(tl, ctx, 0.4, 6)
      tweenToIdle(tl, pose, waveEnd, 0.5, "power2.inOut")
    },
  },

  /* Points at the page with one finger — used by Experience (left hand) and Education (right). */
  point: {
    priority: 50,
    build(tl, ctx) {
      const { pose } = ctx
      const dir = ctx.hand === "L" ? -1 : 1
      const arm = pose[armKey(ctx.hand)]
      relaxOther(tl, ctx, 0, 0.26)
      tweenPartial(
        tl,
        pose,
        {
          spine: v3(0.03, dir * 0.08, dir * -0.05),
          chest: v3(0.02, dir * 0.2, 0),
          head: v3(0.02, dir * 0.3, dir * -0.05),
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 0.98,
        },
        0.34,
        "power2.out",
        0.02,
      )
      gestureArm(tl, ctx, ARM_POINT, 0.02, 0.3, "back.out(1.7)")
      tl.call(
        () => {
          if (ctx.line) ctx.say(ctx.line, 4200)
        },
        undefined,
        0.34,
      )
      const hold = 0.5
      tl.to(arm.elbow, { z: 0.3, duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: 3 }, hold)
      tl.to(arm.shoulder, { z: 2.3, duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: 3 }, hold)
      const out = hold + 1.2
      tweenToIdle(tl, pose, out, 0.52, "power2.inOut")
    },
  },

  /* Projects: one-handed web shot, then the same hand presents the work. */
  webShoot: {
    priority: 50,
    fixedHand: "R",
    build(tl, ctx) {
      const { pose, fx } = ctx
      relaxOther(tl, ctx, 0, 0.26)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.11, 0),
          rootRot: v3(0.02, 0, 0),
          hips: v3(0.05, -0.12, 0),
          spine: v3(0.08, -0.12, 0.04),
          chest: v3(0.05, -0.18, 0),
          neck: v3(-0.04, -0.06, 0),
          head: v3(0.02, -0.24, 0.04),
          legL: LEG_STANCE,
          legR: LEG_STANCE,
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 0.98,
        },
        0.3,
        "power2.out",
        0.02,
      )
      gestureArm(tl, ctx, ARM_WEB_SHOOT, 0.04, 0.3, "back.out(1.8)")

      const fire = 0.36
      fireWeb(tl, fx, "R", fire, 1.45, 0.5)
      tl.to(pose.armR.shoulder, { z: 2.0, duration: 0.07, ease: "power2.out", yoyo: true, repeat: 1 }, fire)
      tl.to(pose.armR.wrist, { z: 0.85, duration: 0.07, ease: "power2.out", yoyo: true, repeat: 1 }, fire)
      tl.call(
        () => {
          if (ctx.line) ctx.say(ctx.line, 4300)
        },
        undefined,
        fire + 0.02,
      )

      const present = fire + 1.0
      tweenPartial(
        tl,
        pose,
        {
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 1.02,
          head: v3(0, -0.3, 0.06),
          chest: v3(0, -0.16, 0),
        },
        0.35,
        "power2.out",
        present,
      )
      tweenPartial(tl, pose.armR, ARM_PRESENT, 0.42, "power3.out", present)
      tl.to(pose.armR.shoulder, { z: -0.6, duration: 0.42, ease: "sine.inOut", yoyo: true, repeat: 3 }, present + 0.42)
      tl.to(pose.armR.shoulder, { x: -0.88, duration: 0.42, ease: "sine.inOut", yoyo: true, repeat: 3 }, present + 0.42)
      const out = present + 0.42 + 0.42 * 4
      tweenToIdle(tl, pose, out, 0.55, "power2.inOut")
    },
  },

  /* Skills: confident thumbs-up. */
  thumbsUp: {
    priority: 50,
    fixedHand: "L",
    build(tl, ctx) {
      const { pose } = ctx
      relaxOther(tl, ctx, 0, 0.26)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, 0.02, 0),
          chest: v3(-0.04, 0.1, 0),
          head: v3(-0.04, 0.06, 0.07),
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 1.05,
        },
        0.3,
        "power2.out",
        0.02,
      )
      gestureArm(tl, ctx, ARM_THUMBS_UP, 0.02, 0.32, "back.out(2)")
      tl.call(
        () => {
          if (ctx.line) ctx.say(ctx.line, 4200)
        },
        undefined,
        0.32,
      )
      tl.to(pose.armL.elbow, { z: 0.74, duration: 0.22, ease: "sine.inOut", yoyo: true, repeat: 5 }, 0.44)
      tl.to(pose.armL.shoulder, { z: 2.2, duration: 0.22, ease: "sine.inOut", yoyo: true, repeat: 5 }, 0.44)
      tl.to(pose.head, { x: 0.08, duration: 0.18, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0.5)
      const out = 0.44 + 0.22 * 6 + 0.2
      tweenToIdle(tl, pose, out, 0.5, "power2.inOut")
    },
  },

  /* Idle: slowly scans left and right with subtle weight shifts (hands stay relaxed). */
  lookAround: {
    priority: 20,
    build(tl, ctx) {
      const { pose } = ctx
      const dir = Math.random() < 0.5 ? -1 : 1
      tweenPartial(
        tl,
        pose,
        {
          hips: v3(0.02, 0, dir * 0.03),
          spine: v3(0.03, dir * 0.06, 0),
          chest: v3(0.02, dir * 0.08, dir * 0.02),
          neck: v3(0, dir * 0.12, 0),
          head: v3(0.02, dir * 0.45, dir * 0.08),
          eyeL: { ...EYE_NEUTRAL, px: dir * 0.02 },
          eyeR: { ...EYE_NEUTRAL, px: dir * 0.02 },
        },
        0.5,
        "power2.out",
        0.05,
      )
      tl.to(pose.head, { y: dir * 0.12, duration: 0.14, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0.55)
      tl.to(pose.chest, { y: dir * 0.14, duration: 0.55, ease: "sine.inOut" }, 0.7)
      tweenPartial(
        tl,
        pose,
        {
          hips: v3(0.02, 0, -dir * 0.03),
          spine: v3(0.03, -dir * 0.05, 0),
          chest: v3(0.02, -dir * 0.08, -dir * 0.02),
          neck: v3(0, -dir * 0.1, 0),
          head: v3(0.02, -dir * 0.4, -dir * 0.07),
          eyeL: { ...EYE_NEUTRAL, px: -dir * 0.02 },
          eyeR: { ...EYE_NEUTRAL, px: -dir * 0.02 },
        },
        0.5,
        "power2.inOut",
        0.95,
      )
      tweenToIdle(tl, pose, 1.85, 0.6, "power2.inOut")
    },
  },

  /* Funny curious tilt with mismatched eye lenses and a questioning hand. */
  curious: {
    priority: 20,
    build(tl, ctx) {
      const { pose } = ctx
      const dir = Math.random() < 0.5 ? -1 : 1
      relaxOther(tl, ctx, 0, 0.25)
      gestureArm(tl, ctx, ARM_CURIOUS, 0.05, 0.35, "back.out(1.6)")
      tl.call(
        () => {
          if (ctx.line) ctx.say(ctx.line, 4200)
        },
        undefined,
        0.12,
      )
      tweenPartial(
        tl,
        pose,
        {
          hips: v3(0.02, 0, dir * 0.04),
          spine: v3(0.03, 0, dir * 0.05),
          chest: v3(0.02, dir * 0.05, dir * 0.03),
          head: v3(0.06, dir * 0.42, dir * 0.2),
          eyeL: { sx: 1.08, sy: 1.06, tilt: 0.06, px: dir * 0.015, py: 0.004 },
          eyeR: { sx: 0.98, sy: 0.82, tilt: 0.18, px: dir * 0.015, py: 0 },
          eyeGlow: 0.88,
        },
        0.45,
        "power2.out",
        0.08,
      )
      tl.to(pose.head, { y: dir * 0.3, z: dir * 0.12, duration: 0.5, ease: "sine.inOut" }, 0.85)
      tl.to(pose.head, { y: dir * 0.45, z: dir * 0.22, duration: 0.5, ease: "sine.inOut" }, 1.35)
      tweenToIdle(tl, pose, 1.95, 0.55, "power2.inOut")
    },
  },

  /* Bored superhero: tugs at the other glove while the other hand stays relaxed. */
  gloveAdjust: {
    priority: 20,
    build(tl, ctx) {
      const { pose } = ctx
      const dir = ctx.hand === "R" ? -1 : 1
      const arm = pose[armKey(ctx.hand)]
      relaxOther(tl, ctx, 0, 0.3)
      gestureArm(tl, ctx, ARM_GLOVE_TUG, 0.02, 0.42, "power2.inOut")
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.04, 0),
          spine: v3(0.12, 0, 0),
          chest: v3(0.12, 0, 0),
          neck: v3(0.08, 0, 0),
          head: v3(0.32, dir * 0.2, dir * 0.05),
          eyeL: { ...EYE_FOCUSED, py: -0.014, px: dir * 0.012 },
          eyeR: { ...EYE_FOCUSED, py: -0.014, px: dir * 0.012 },
          eyeGlow: 0.82,
        },
        0.42,
        "power2.out",
        0.05,
      )
      tl.to(arm.elbow, { y: -0.14, duration: 0.16, ease: "sine.inOut", yoyo: true, repeat: 3 }, 0.56)
      tl.to(arm.elbow, { z: -1.42, duration: 0.16, ease: "sine.inOut", yoyo: true, repeat: 3 }, 0.56)
      tl.to(arm.wrist, { x: 0.22, duration: 0.16, ease: "sine.inOut", yoyo: true, repeat: 3 }, 0.56)
      tweenToIdle(tl, pose, 1.78, 0.55, "power2.inOut")
    },
  },

  /* Playful one-arm stretch with a sleepy squint. */
  stretch: {
    priority: 20,
    build(tl, ctx) {
      const { pose } = ctx
      const dir = ctx.hand === "R" ? 1 : -1
      relaxOther(tl, ctx, 0, 0.3)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, 0.04, 0),
          spine: v3(-0.06, 0, -dir * 0.14),
          chest: v3(-0.06, 0, -dir * 0.08),
          neck: v3(-0.02, 0, 0),
          head: v3(-0.08, 0, dir * 0.1),
          eyeL: EYE_SLEEPY,
          eyeR: EYE_SLEEPY,
          eyeGlow: 0.55,
        },
        0.5,
        "power2.out",
        0.1,
      )
      gestureArm(tl, ctx, ARM_STRETCH, 0.05, 0.55, "back.out(1.4)")
      tl.to(pose.spine, { z: -dir * 0.22, duration: 0.55, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0.75)
      tl.to(pose.head, { z: dir * 0.18, duration: 0.55, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0.75)
      tweenToIdle(tl, pose, 2.15, 0.6, "power2.inOut")
    },
  },

  /* Spidey-sense: sharp head snap, alert lenses, tingle rings, fingers to the temple. */
  spideySense: {
    priority: 20,
    build(tl, ctx) {
      const { pose, fx } = ctx
      const dir = Math.random() < 0.5 ? -1 : 1
      relaxOther(tl, ctx, 0, 0.2)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.27, 0),
          rootRot: v3(0.03, 0, 0),
          hips: v3(0.12, 0, dir * 0.04),
          spine: v3(0.16, dir * 0.08, dir * 0.04),
          chest: v3(0.1, dir * 0.14, 0),
          neck: v3(-0.06, dir * 0.2, 0),
          head: v3(-0.04, dir * 0.62, dir * 0.08),
          legL: LEG_HALF_CROUCH,
          legR: LEG_HALF_CROUCH,
          eyeL: { ...EYE_ALERT, px: dir * 0.02 },
          eyeR: { ...EYE_ALERT, px: dir * 0.02 },
          eyeGlow: 1.75,
        },
        0.16,
        "power4.out",
        0.02,
      )
      gestureArm(tl, ctx, ARM_TEMPLE, 0.04, 0.2, "back.out(2)")
      tl.set(fx, { spidey: 0 }, 0.02)
      tl.to(fx, { spidey: 1, duration: 0.95, ease: "power1.out" }, 0.04)
      tl.to(pose.head, { y: dir * 0.36, duration: 0.42, ease: "sine.inOut" }, 0.42)
      tl.to(pose.head, { y: dir * 0.52, z: dir * 0.14, duration: 0.36, ease: "sine.inOut" }, 0.88)
      tweenToIdle(tl, pose, 1.08, 0.6, "power2.inOut")
      tl.set(fx, { spidey: 0 }, 1.8)
    },
  },

  /* Fast scroll: quick startled hop with one open hand thrown up. */
  surprise: {
    priority: 30,
    build(tl, ctx) {
      const { pose } = ctx
      const dir = Math.random() < 0.5 ? -1 : 1
      const arm = pose[armKey(ctx.hand)]
      relaxOther(tl, ctx, 0, 0.14)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, 0.16, 0),
          rootRot: v3(-0.08, 0, 0),
          hips: v3(-0.08, 0, 0),
          spine: v3(-0.14, 0, 0),
          chest: v3(-0.08, 0, 0),
          neck: v3(-0.08, 0, 0),
          head: v3(-0.2, dir * 0.1, 0),
          legL: { ...LEG_JUMP_TUCK, hip: v3(-0.45, 0.06, 0.14), knee: 0.9, ankle: v3(0.2, 0.05, -0.1) },
          legR: { ...LEG_JUMP_TUCK, hip: v3(-0.45, 0.06, 0.14), knee: 0.9, ankle: v3(0.2, 0.05, -0.1) },
          eyeL: EYE_SURPRISED,
          eyeR: EYE_SURPRISED,
          eyeGlow: 1.5,
        },
        0.16,
        "back.out(2)",
        0.02,
      )
      gestureArm(tl, ctx, ARM_STARTLE, 0.02, 0.18, "back.out(2.4)")
      tl.to(arm.wrist, { x: -0.54, duration: 0.09, ease: "sine.inOut", yoyo: true, repeat: 3 }, 0.2)
      tl.to(pose.root, { y: -0.08, duration: 0.2, ease: "power2.in" }, 0.5)
      tweenToIdle(tl, pose, 0.62, 0.5, "power3.out")
    },
  },

  /* Confident superhero pose: fist on hip, chest out, slow satisfied look. */
  heroPose: {
    priority: 20,
    build(tl, ctx) {
      const { pose } = ctx
      relaxOther(tl, ctx, 0, 0.3)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, 0.03, 0),
          hips: v3(0, 0.06, 0),
          spine: v3(-0.07, 0.04, 0),
          chest: v3(-0.06, 0.02, 0),
          neck: v3(0.02, 0, 0),
          head: v3(-0.08, 0.1, -0.05),
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 0.98,
        },
        0.35,
        "power3.out",
        0.05,
      )
      gestureArm(tl, ctx, ARM_HERO_HIP, 0.05, 0.4, "back.out(1.6)")
      tweenPartial(
        tl,
        pose,
        { head: v3(-0.05, -0.12, 0.06), eyeL: EYE_HAPPY, eyeR: EYE_HAPPY, eyeGlow: 1.06 },
        0.4,
        "power2.out",
        0.95,
      )
      tweenToIdle(tl, pose, 2.05, 0.6, "power2.inOut")
    },
  },

  /* Crouch, spring into a small leap with one hand reaching out, land and stand. */
  crouchJump: {
    priority: 20,
    build(tl, ctx) {
      const { pose, fx } = ctx
      relaxOther(tl, ctx, 0, 0.22)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.58, 0),
          rootRot: v3(0.08, 0, 0),
          hips: v3(0.24, 0, 0),
          spine: v3(0.36, 0, 0),
          chest: v3(0.16, 0, 0),
          neck: v3(-0.16, 0, 0),
          head: v3(-0.2, 0, 0),
          legL: LEG_CROUCH,
          legR: LEG_CROUCH,
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 0.92,
        },
        0.34,
        "power2.out",
        0.02,
      )
      gestureArm(tl, ctx, ARM_WINDUP, 0.02, 0.3, "power2.out")

      const launch = 0.36
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, 0.56, 0),
          rootRot: v3(-0.04, 0, 0),
          hips: v3(0.05, 0, 0),
          spine: v3(0.04, 0, 0),
          chest: v3(0, 0, 0),
          neck: v3(0, 0, 0),
          head: v3(-0.2, 0, 0),
          legL: LEG_JUMP_TUCK,
          legR: { ...LEG_JUMP_TUCK, hip: v3(-0.6, 0.06, 0.22), knee: 1.2 },
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 1.12,
        },
        0.3,
        "power2.out",
        launch,
      )
      gestureArm(tl, ctx, ARM_LEAP, launch, 0.3, "back.out(1.8)")

      const land = launch + 0.5
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.56, 0),
          rootRot: v3(0.06, 0, 0),
          hips: v3(0.2, 0, 0),
          spine: v3(0.3, 0, 0),
          chest: v3(0.14, 0, 0),
          neck: v3(-0.12, 0, 0),
          head: v3(-0.12, 0, 0),
          legL: LEG_CROUCH,
          legR: LEG_CROUCH,
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
        },
        0.16,
        "power3.in",
        land,
      )
      gestureArm(tl, ctx, ARM_TRAIL, land + 0.02, 0.2, "power2.out")
      impactRing(tl, fx, land + 0.14)
      tweenToIdle(tl, pose, land + 0.42, 0.55, "power2.inOut")
    },
  },

  /* Web-swing inspired stunt: leap, web up, pendulum swing, drop and land. */
  swing: {
    priority: 20,
    build(tl, ctx) {
      const { pose, fx } = ctx
      relaxOther(tl, ctx, 0, 0.2)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.3, 0),
          rootRot: v3(0.05, 0, 0),
          hips: v3(0.14, 0, 0),
          spine: v3(0.2, 0, 0),
          chest: v3(0.08, 0, 0),
          neck: v3(-0.1, 0, 0),
          head: v3(-0.25, 0, 0),
          legL: LEG_HALF_CROUCH,
          legR: LEG_HALF_CROUCH,
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 0.95,
        },
        0.24,
        "power2.out",
        0.01,
      )

      const leap = 0.26
      gestureArm(tl, ctx, ARM_WEB_GRAB, leap, 0.26, "back.out(1.9)")
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0.1, 0.26, 0),
          rootRot: v3(-0.06, 0, -0.12),
          hips: v3(0, 0, 0.05),
          spine: v3(-0.06, 0, -0.06),
          chest: v3(-0.04, 0, 0),
          neck: v3(0.04, 0, 0),
          head: v3(-0.4, 0.05, 0),
          legL: { ...LEG_DANGLE, hip: v3(-0.55, 0.06, 0.1), knee: 0.9 },
          legR: { ...LEG_DANGLE, hip: v3(-0.15, 0.06, 0.08), knee: 0.45 },
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 1.12,
        },
        0.3,
        "power2.out",
        leap,
      )
      fireWeb(tl, fx, ctx.hand, leap + 0.08, 4.4, 1.25)

      const sw = leap + 0.4
      tl.to(pose.rootRot, { z: 0.32, x: -0.04, duration: 0.42, ease: "sine.inOut" }, sw)
      tl.to(pose.root, { x: -0.34, y: 0.3, duration: 0.42, ease: "sine.inOut" }, sw)
      tl.to(pose.rootRot, { z: -0.24, duration: 0.42, ease: "sine.inOut" }, sw + 0.42)
      tl.to(pose.root, { x: 0.18, y: 0.26, duration: 0.42, ease: "sine.inOut" }, sw + 0.42)
      tl.to(pose.rootRot, { z: 0.08, duration: 0.3, ease: "sine.inOut" }, sw + 0.84)
      tl.to(pose.root, { x: 0, y: 0.28, duration: 0.3, ease: "sine.inOut" }, sw + 0.84)
      tl.to(pose.legL.hip, { x: 0.1, duration: 0.42, ease: "sine.inOut", yoyo: true, repeat: 1 }, sw)
      tl.to(pose.legR.hip, { x: -0.45, duration: 0.42, ease: "sine.inOut", yoyo: true, repeat: 1 }, sw + 0.2)

      const drop = sw + 0.98
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.54, 0),
          rootRot: v3(0.06, 0, 0),
          hips: v3(0.2, 0, 0),
          spine: v3(0.34, 0, 0),
          chest: v3(0.16, 0, 0),
          neck: v3(-0.14, 0, 0),
          head: v3(-0.16, 0, 0),
          legL: LEG_CROUCH,
          legR: LEG_CROUCH,
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 1.05,
        },
        0.2,
        "power3.in",
        drop,
      )
      gestureArm(tl, ctx, ARM_TRAIL, drop + 0.02, 0.24, "power2.out")
      impactRing(tl, fx, drop + 0.18)
      tweenToIdle(tl, pose, drop + 0.38, 0.55, "power2.inOut")
    },
  },

  /* Hanging pose: one hand holds a web line overhead while the body sways. */
  hang: {
    priority: 20,
    build(tl, ctx) {
      const { pose, fx } = ctx
      relaxOther(tl, ctx, 0, 0.2)
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.3, 0),
          rootRot: v3(0.04, 0, 0),
          hips: v3(0.12, 0, 0),
          spine: v3(0.18, 0, 0),
          chest: v3(0.08, 0, 0),
          neck: v3(-0.08, 0, 0),
          head: v3(-0.3, 0, 0),
          legL: LEG_HALF_CROUCH,
          legR: LEG_HALF_CROUCH,
          eyeL: EYE_FOCUSED,
          eyeR: EYE_FOCUSED,
          eyeGlow: 0.95,
        },
        0.22,
        "power2.out",
        0.01,
      )

      const up = 0.24
      gestureArm(tl, ctx, ARM_WEB_GRAB, up, 0.28, "back.out(1.9)")
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, 0.3, 0),
          rootRot: v3(-0.04, 0, 0.03),
          hips: v3(0.06, 0, 0.03),
          spine: v3(0.02, 0, 0.02),
          chest: v3(0, 0, 0),
          neck: v3(0.02, 0, 0),
          head: v3(-0.32, 0, 0),
          legL: { ...LEG_DANGLE, hip: v3(-0.4, 0.06, 0.1), knee: 0.7 },
          legR: { ...LEG_DANGLE, hip: v3(-0.12, 0.06, 0.08), knee: 0.45 },
          eyeL: EYE_NEUTRAL,
          eyeR: EYE_NEUTRAL,
          eyeGlow: 0.9,
        },
        0.3,
        "power2.out",
        up,
      )
      fireWeb(tl, fx, ctx.hand, up + 0.06, 4.2, 1.02)

      const hold = up + 0.36
      tl.to(pose.head, { y: 0.36, z: 0.08, duration: 0.46, ease: "sine.inOut" }, hold)
      tl.to(pose.rootRot, { z: -0.06, duration: 0.5, ease: "sine.inOut" }, hold)
      tl.to(pose.legL.hip, { x: -0.1, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 1 }, hold)
      tl.to(pose.legR.hip, { x: -0.4, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 1 }, hold)
      tl.to(pose.head, { y: -0.34, z: -0.07, duration: 0.56, ease: "sine.inOut" }, hold + 0.5)
      tl.to(pose.rootRot, { z: 0.04, duration: 0.56, ease: "sine.inOut" }, hold + 0.5)

      const drop = up + 1.5
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -0.54, 0),
          rootRot: v3(0.06, 0, 0),
          hips: v3(0.2, 0, 0),
          spine: v3(0.34, 0, 0),
          chest: v3(0.16, 0, 0),
          neck: v3(-0.14, 0, 0),
          head: v3(-0.16, 0, 0),
          legL: LEG_CROUCH,
          legR: LEG_CROUCH,
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 1.02,
        },
        0.2,
        "power3.in",
        drop,
      )
      gestureArm(tl, ctx, ARM_TRAIL, drop + 0.02, 0.24, "power2.out")
      impactRing(tl, fx, drop + 0.18)
      tweenToIdle(tl, pose, drop + 0.38, 0.55, "power2.inOut")
    },
  },

  /* Sitting pose: one hand rests on the raised knee, the other supports on the ground. */
  sit: {
    priority: 20,
    build(tl, ctx) {
      const { pose } = ctx
      const hand = ctx.hand
      const restKey = armKey(hand)
      const supportKey = hand === "L" ? "armR" : "armL"
      const down = 0.55
      tweenPartial(
        tl,
        pose,
        {
          root: v3(0, -1.08, 0),
          rootRot: v3(0, 0, 0),
          hips: v3(-0.22, 0, 0),
          spine: v3(-0.06, 0, 0),
          chest: v3(0.06, 0, 0),
          neck: v3(0.02, 0, 0),
          head: v3(0.04, 0.08, 0),
          legL: hand === "L" ? LEG_SIT_KNEE_UP : LEG_SIT_EXTENDED,
          legR: hand === "R" ? LEG_SIT_KNEE_UP : LEG_SIT_EXTENDED,
          eyeL: EYE_HAPPY,
          eyeR: EYE_HAPPY,
          eyeGlow: 0.88,
        },
        down,
        "power3.inOut",
        0.02,
      )
      tweenPartial(tl, pose[restKey], ARM_SIT_REST, down, "power2.inOut", 0.02)
      tweenPartial(tl, pose[supportKey], ARM_SIT_SUPPORT, down, "power2.inOut", 0.02)

      tl.to(pose.head, { y: 0.4, z: 0.08, duration: 0.5, ease: "sine.inOut" }, down + 0.3)
      tl.to(pose.head, { y: -0.38, z: -0.06, duration: 0.65, ease: "sine.inOut" }, down + 0.95)
      tl.to(pose.head, { y: 0.1, z: 0.03, duration: 0.4, ease: "sine.inOut" }, down + 1.7)
      tweenToIdle(tl, pose, down + 2.15, 0.65, "power2.inOut")
    },
  },
}

/* ------------------------------------------------------------------ */
/* Controller                                                          */
/* ------------------------------------------------------------------ */

/**
 * Dedicated choreography brain for the spider character. GSAP timelines tween plain
 * channel objects on `pose` / `fx`; the rig reads them every frame. It resolves
 * priorities between landing, section gestures, scroll reactions and random idles and
 * guarantees that only one hand ever gestures at a time.
 */
export class SpiderAnimationController {
  readonly pose: FullPose = createIdlePose()
  readonly fx: FxState = {
    appear: 0,
    webHand: null,
    webLength: 0,
    webOpacity: 0,
    webSplat: 0,
    spidey: 0,
    impact: 0,
  }

  pointer = { x: 0, y: 0 }
  scrollLookTarget = 0
  dwellActive = false
  section: string | null = null
  activeClip: ClipName | null = null
  activePriority = 0
  lastHand: Hand = "L"
  reducedMotion = false

  private announcedSection: string | null = null
  private pendingSection: string | null = null
  private timeline: gsap.core.Timeline | null = null
  private randomCall: gsap.core.Tween | null = null
  private lastRandomClip: ClipName | null = null
  private lastSurpriseAt = -10000
  private onSay?: (text: string, durationMs?: number) => void

  constructor(options: ControllerOptions = {}) {
    this.onSay = options.onSay
    this.reducedMotion = Boolean(options.reducedMotion)
  }

  setOnSay(callback: (text: string, durationMs?: number) => void) {
    this.onSay = callback
  }

  private say(text: string, durationMs = 4300) {
    this.onSay?.(text, durationMs)
  }

  private alternateHand(): Hand {
    return this.lastHand === "R" ? "L" : "R"
  }

  private killTimeline() {
    if (this.timeline) {
      this.timeline.kill()
      this.timeline = null
    }
    gsap.killTweensOf(this.fx)
    this.fx.webHand = null
    this.fx.webOpacity = 0
    this.fx.spidey = 0
    this.fx.impact = 0
  }

  private clearRandom() {
    if (this.randomCall) {
      this.randomCall.kill()
      this.randomCall = null
    }
  }

  /** Fades the character in when no landing intro plays (returning visits / reduced motion). */
  showIdle() {
    gsap.to(this.fx, { appear: 1, duration: this.reducedMotion ? 0.01 : 0.35, ease: "power2.out" })
    this.scheduleRandom()
  }

  startGreeting() {
    // The landing sequence greets the visitor at the top of the page, so Home should not
    // immediately replay its own section wave right after it.
    this.announcedSection = "home"
    if (this.reducedMotion) {
      this.play("wave", { hand: "R", line: GREETING_LINE, priority: 100 })
    } else {
      this.play("landing", { hand: "L", line: GREETING_LINE, priority: 100 })
    }
  }

  play(
    name: ClipName,
    opts: { hand?: Hand; priority?: number; line?: string } = {},
  ): boolean {
    const def = CLIPS[name]
    const priority = opts.priority ?? def.priority
    if (this.timeline && priority < this.activePriority) return false

    // Cross-fading from a finished clip that left the body in a special pose (sitting,
    // crouching, swinging...) needs a quick way back to the neutral stance; otherwise
    // channels the new clip never touches (root height, legs) would stay behind.
    const interruptedBodyPose =
      this.timeline !== null && this.activeClip !== null && this.activeClip !== "landing"

    this.killTimeline()
    this.clearRandom()

    const hand: Hand = opts.hand ?? def.fixedHand ?? this.alternateHand()
    this.lastHand = hand
    this.activeClip = name
    this.activePriority = priority

    const ctx: ClipContext = {
      pose: this.pose,
      fx: this.fx,
      hand,
      line: opts.line,
      say: (text, durationMs) => this.say(text, durationMs),
    }

    const tl = gsap.timeline({ paused: true })
    if (interruptedBodyPose && name !== "landing") {
      const idle = createIdlePose()
      // Added before the clip's own tweens so the new clip always wins shared channels.
      tweenPartial(
        tl,
        this.pose,
        {
          root: idle.root,
          rootRot: idle.rootRot,
          hips: idle.hips,
          spine: idle.spine,
          chest: idle.chest,
          neck: idle.neck,
          legL: idle.legL,
          legR: idle.legR,
        },
        0.32,
        "power2.out",
        0,
      )
    }
    def.build(tl, ctx)
    if (name !== "landing" && this.fx.appear < 0.9) {
      tl.fromTo(
        this.fx,
        { appear: Math.max(this.fx.appear, 0.01) },
        { appear: 1, duration: this.reducedMotion ? 0.01 : 0.3, ease: "power2.out" },
        0,
      )
    }
    tl.eventCallback("onComplete", () => this.handleComplete(tl))
    tl.play(0)
    this.timeline = tl
    return true
  }

  private handleComplete(tl: gsap.core.Timeline) {
    if (this.timeline !== tl) return
    this.timeline = null
    const finished = this.activeClip
    this.activeClip = null
    this.activePriority = 0
    // The landing sequence ends waving with the right hand; record that for alternation.
    if (finished === "landing") this.lastHand = "R"

    if (this.pendingSection) {
      const pending = this.pendingSection
      this.pendingSection = null
      this.evaluateSection(pending)
      return
    }
    this.scheduleRandom()
  }

  private pickRandomClip(): ClipName {
    const pool = RANDOM_POOL.filter((entry) => entry.clip !== this.lastRandomClip)
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0)
    let roll = Math.random() * total
    for (const entry of pool) {
      roll -= entry.weight
      if (roll <= 0) return entry.clip
    }
    return pool[0]?.clip ?? "lookAround"
  }

  private scheduleRandom() {
    this.clearRandom()
    if (this.reducedMotion) return
    const delay = 7 + Math.random() * 8
    this.randomCall = gsap.delayedCall(delay, () => {
      this.randomCall = null
      if (this.timeline || (typeof document !== "undefined" && document.hidden)) {
        this.scheduleRandom()
        return
      }
      const clip = this.pickRandomClip()
      this.lastRandomClip = clip
      this.play(clip, { priority: 20 })
    })
  }

  /* ---------------------------- website hooks ---------------------------- */

  setSection(id: string | null) {
    if (id === this.section) return
    this.section = id
    if (!id) return
    this.evaluateSection(id)
  }

  private evaluateSection(id: string) {
    const script = SECTION_SCRIPTS[id]
    if (!script) {
      this.announcedSection = id
      return
    }
    if (id === this.announcedSection) return
    // Only the intro landing owns the stage. Any other active gesture (another section,
    // an idle clip or a surprise) cross-fades straight into the new section's gesture so
    // quick scrolling stays fluid instead of queuing stale animations.
    if (this.timeline && this.activePriority >= 100) {
      this.pendingSection = id
      return
    }
    this.announcedSection = id
    this.play(script.clip, { hand: script.hand, line: script.line, priority: 50 })
  }

  setScrollLook(target: number) {
    this.scrollLookTarget = Math.max(-1, Math.min(1, target))
    if (target !== 0) this.cancelIdleClip()
  }

  /** A random idle should never fight with the look-up/look-down scroll reaction. */
  private cancelIdleClip() {
    if (!this.timeline || this.activePriority > 20) return
    this.killTimeline()
    this.activeClip = null
    this.activePriority = 5
    const tl = gsap.timeline({ paused: true })
    tweenToIdle(tl, this.pose, 0, 0.42, "power2.out")
    tl.eventCallback("onComplete", () => {
      if (this.timeline !== tl) return
      this.timeline = null
      this.activePriority = 0
      this.scheduleRandom()
    })
    tl.play(0)
    this.timeline = tl
  }

  setDwell(active: boolean) {
    this.dwellActive = active
  }

  reactToFastScroll() {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now()
    if (now - this.lastSurpriseAt < 3600) return
    if (this.timeline && this.activePriority >= 30) return
    if (this.reducedMotion) return
    this.lastSurpriseAt = now
    this.play("surprise", { hand: this.alternateHand(), priority: 30 })
  }

  dispose() {
    this.killTimeline()
    this.clearRandom()
    gsap.killTweensOf(this.fx)
  }
}
