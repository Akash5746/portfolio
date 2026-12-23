import gsap from "gsap"

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface FingerPose {
  index: number
  middle: number
  ring: number
  pinky: number
}

export interface ArmPose {
  shoulder: Vec3
  elbow: Vec3
  wrist: Vec3
  fingers: FingerPose
  spread: number
  thumb: Vec3
  thumbTip: number
}

export interface LegPose {
  hip: Vec3
  knee: number
  ankle: Vec3
}

export interface EyePose {
  sx: number
  sy: number
  /** outer corner lift, positive raises the outer edge of each lens */
  tilt: number
  px: number
  py: number
}

/**
 * Every number the animation controller drives. Arm and leg poses are authored for the
 * right limb and mirrored for the left one by the rig, so the same preset works on both sides.
 */
export interface FullPose {
  root: Vec3
  rootRot: Vec3
  hips: Vec3
  spine: Vec3
  chest: Vec3
  neck: Vec3
  head: Vec3
  armL: ArmPose
  armR: ArmPose
  legL: LegPose
  legR: LegPose
  eyeL: EyePose
  eyeR: EyePose
  eyeGlow: number
}

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
const fingers = (index: number, middle = index, ring = index, pinky = index): FingerPose => ({
  index,
  middle,
  ring,
  pinky,
})

/* ------------------------------------------------------------------ */
/* Arm presets (canonical right arm — the rig mirrors them for left)   */
/* ------------------------------------------------------------------ */

export const ARM_RELAXED: ArmPose = {
  shoulder: v3(0.05, 0.02, 0.14),
  elbow: v3(-0.28, 0, 0.02),
  wrist: v3(0.04, -0.95, 0),
  fingers: fingers(0.34, 0.38, 0.42, 0.46),
  spread: 0.1,
  thumb: v3(0.12, -0.3, -0.8),
  thumbTip: 0.55,
}

/** Trailing arm during jumps and swings — a touch of air drag. */
export const ARM_TRAIL: ArmPose = {
  shoulder: v3(0.35, 0.15, 0.42),
  elbow: v3(-0.35, 0, 0.2),
  wrist: v3(0.05, -0.8, 0.1),
  fingers: fingers(0.3, 0.34, 0.38, 0.42),
  spread: 0.25,
  thumb: v3(0.12, -0.3, -0.6),
  thumbTip: 0.45,
}

/** Open hand raised beside the head, palm to the viewer. */
export const ARM_WAVE: ArmPose = {
  shoulder: v3(-0.12, 0.05, 2.38),
  elbow: v3(0, 0, 0.62),
  wrist: v3(0, 0.12, 0),
  fingers: fingers(0.05, 0.06, 0.07, 0.09),
  spread: 0.6,
  thumb: v3(0.05, -0.3, 0.45),
  thumbTip: 0.1,
}

/** Index finger extended, other fingers curled — pointing at the page content. */
export const ARM_POINT: ArmPose = {
  shoulder: v3(-0.32, 0.16, 2.22),
  elbow: v3(0, 0, 0.2),
  wrist: v3(0, 0, 0),
  fingers: { index: 0.03, middle: 1.32, ring: 1.4, pinky: 1.46 },
  spread: 0.08,
  thumb: v3(0.1, -0.2, -0.9),
  thumbTip: 0.6,
}

/** Confident thumbs-up. */
export const ARM_THUMBS_UP: ArmPose = {
  shoulder: v3(0, 0.12, 2.12),
  elbow: v3(0, 0, 0.62),
  wrist: v3(0.06, 0, -0.08),
  fingers: fingers(1.52, 1.52, 1.52, 1.5),
  spread: 0,
  thumb: v3(0.15, -0.1, -1.4),
  thumbTip: 0.15,
}

/**
 * Classic web-shooter aimed across the body toward the page content: index and pinky
 * out, middle and ring curled, thumb folded, wrist cocked up and to the left.
 */
export const ARM_WEB_SHOOT: ArmPose = {
  shoulder: v3(-0.2, 0.0, 2.2),
  elbow: v3(0, 0, 1.65),
  wrist: v3(0.05, 0.05, 0.35),
  fingers: { index: 0.02, middle: 1.45, ring: 1.5, pinky: 0.06 },
  spread: 0.35,
  thumb: v3(0.1, -0.25, -1.0),
  thumbTip: 0.75,
}

/** Open palm sweeping toward the work that lives to the left of the widget. */
export const ARM_PRESENT: ArmPose = {
  shoulder: v3(-1.0, 0.3, -0.72),
  elbow: v3(-0.3, 0, -0.15),
  wrist: v3(-0.55, -0.35, -0.3),
  fingers: fingers(0.1, 0.08, 0.07, 0.05),
  spread: 0.55,
  thumb: v3(0, -0.3, 0.35),
  thumbTip: 0.1,
}

/** Hand planted flat on the ground for the superhero landing. */
export const ARM_PLANT: ArmPose = {
  shoulder: v3(-0.62, 0.0, 0.34),
  elbow: v3(-0.22, 0, 0.08),
  wrist: v3(-0.55, -0.25, 0.15),
  fingers: fingers(0.08, 0.06, 0.05, 0.04),
  spread: 0.55,
  thumb: v3(0.05, -0.2, 0.35),
  thumbTip: 0.1,
}

/** Arm reaching straight up to grab a web line for hangs and swings. */
export const ARM_WEB_GRAB: ArmPose = {
  shoulder: v3(-0.18, 0.12, 2.88),
  elbow: v3(0, 0, 0.34),
  wrist: v3(0.12, 0.1, 0.08),
  fingers: fingers(0.95, 0.98, 1.02, 1.04),
  spread: 0,
  thumb: v3(0.18, -0.2, -1.08),
  thumbTip: 0.45,
}

/** Fist planted on the hip for a heroic stance. */
export const ARM_HERO_HIP: ArmPose = {
  shoulder: v3(-0.18, 0.26, 0.74),
  elbow: v3(-0.2, 0, -1.18),
  wrist: v3(0, -0.5, 0),
  fingers: fingers(1.35, 1.35, 1.35, 1.32),
  spread: 0,
  thumb: v3(0.15, -0.2, -0.85),
  thumbTip: 0.5,
}

/** Reaching across to tug the other glove. */
export const ARM_GLOVE_TUG: ArmPose = {
  shoulder: v3(-0.58, 0.0, -0.14),
  elbow: v3(-0.22, 0, -1.32),
  wrist: v3(0, -0.25, 0),
  fingers: fingers(0.72, 0.78, 0.82, 0.86),
  spread: 0.08,
  thumb: v3(0.1, -0.25, -0.62),
  thumbTip: 0.7,
}

/** Arm reaching up and over for a playful stretch. */
export const ARM_STRETCH: ArmPose = {
  shoulder: v3(-0.16, 0.12, 2.98),
  elbow: v3(0, 0, 0.52),
  wrist: v3(0.12, 0.05, 0.12),
  fingers: fingers(0.06, 0.05, 0.05, 0.06),
  spread: 0.42,
  thumb: v3(0.05, -0.25, 0.36),
  thumbTip: 0.1,
}

/** Two fingers to the temple for a spidey-sense tingle. */
export const ARM_TEMPLE: ArmPose = {
  shoulder: v3(-0.2, 0.0, 2.4),
  elbow: v3(0, 0, 2.16),
  wrist: v3(0.05, 0.1, -1.2),
  fingers: { index: 0.25, middle: 0.2, ring: 1.3, pinky: 1.4 },
  spread: 0.1,
  thumb: v3(0.12, -0.2, -0.9),
  thumbTip: 0.6,
}

/** Startled open hand thrown up on a fast scroll. */
export const ARM_STARTLE: ArmPose = {
  shoulder: v3(-0.22, 0.02, 1.16),
  elbow: v3(-0.55, 0, 0.5),
  wrist: v3(-0.4, -0.2, -0.2),
  fingers: fingers(0.02, 0.03, 0.04, 0.06),
  spread: 0.75,
  thumb: v3(0, -0.28, 0.42),
  thumbTip: 0.05,
}

/** Open hand reaching up on a crouch-jump. */
export const ARM_LEAP: ArmPose = {
  shoulder: v3(-0.5, 0.05, 2.3),
  elbow: v3(0, 0, 0.4),
  wrist: v3(0, 0.05, 0),
  fingers: fingers(0.05, 0.06, 0.08, 0.1),
  spread: 0.55,
  thumb: v3(0.05, -0.28, 0.4),
  thumbTip: 0.1,
}

/** Hand resting on a raised knee while sitting. */
export const ARM_SIT_REST: ArmPose = {
  shoulder: v3(-0.6, 0.0, 0.34),
  elbow: v3(-0.72, 0, -0.42),
  wrist: v3(0.0, -0.55, 0.0),
  fingers: fingers(0.4, 0.42, 0.46, 0.5),
  spread: 0.15,
  thumb: v3(0.12, -0.3, -0.7),
  thumbTip: 0.4,
}

/** Hand flat on the ground beside the hip while sitting. */
export const ARM_SIT_SUPPORT: ArmPose = {
  shoulder: v3(0.2, 0.0, 0.36),
  elbow: v3(-0.08, 0, 0.06),
  wrist: v3(-0.42, -0.35, 0.1),
  fingers: fingers(0.1, 0.08, 0.07, 0.06),
  spread: 0.35,
  thumb: v3(0.05, -0.25, 0.25),
  thumbTip: 0.1,
}

/** Arm cocked back as a wind-up before a jump. */
export const ARM_WINDUP: ArmPose = {
  shoulder: v3(0.32, 0.15, 0.5),
  elbow: v3(-0.5, 0, 0.2),
  wrist: v3(0.05, -0.7, 0.1),
  fingers: fingers(1.2, 1.22, 1.24, 1.26),
  spread: 0,
  thumb: v3(0.15, -0.2, -0.8),
  thumbTip: 0.5,
}

/** Half-raised questioning hand for curious, funny reactions. */
export const ARM_CURIOUS: ArmPose = {
  shoulder: v3(-0.28, 0.05, 1.12),
  elbow: v3(-0.6, 0, 0.7),
  wrist: v3(-0.35, -0.2, -0.3),
  fingers: fingers(0.1, 0.12, 0.14, 0.16),
  spread: 0.5,
  thumb: v3(0.02, -0.28, 0.35),
  thumbTip: 0.15,
}

/* ------------------------------------------------------------------ */
/* Leg presets                                                         */
/* ------------------------------------------------------------------ */

export const LEG_STAND: LegPose = {
  hip: v3(0.0, 0.07, 0.06),
  knee: 0.06,
  ankle: v3(-0.03, 0.05, -0.06),
}

/** Wide, deep superhero crouch (feet stay planted with root.y around -0.58). */
export const LEG_CROUCH: LegPose = {
  hip: v3(-1.15, 0.08, 0.3),
  knee: 1.95,
  ankle: v3(-0.8, 0.06, -0.3),
}

/** Athletic ready stance (pair with root.y around -0.11 to keep feet planted). */
export const LEG_STANCE: LegPose = {
  hip: v3(-0.45, 0.08, 0.18),
  knee: 0.8,
  ankle: v3(-0.35, 0.06, -0.18),
}

/** Half crouch used between jumps and landings. */
export const LEG_HALF_CROUCH: LegPose = {
  hip: v3(-0.78, 0.08, 0.18),
  knee: 1.34,
  ankle: v3(-0.56, 0.06, -0.18),
}

/** Front leg planted for the one-knee landing. */
export const LEG_FRONT_PLANT: LegPose = {
  hip: v3(-1.32, 0.05, 0.26),
  knee: 1.78,
  ankle: v3(-0.46, 0.05, -0.26),
}

/** Rear leg kneeling on the ground for the landing. */
export const LEG_KNEEL: LegPose = {
  hip: v3(0.3, 0.02, 0.14),
  knee: 2.25,
  ankle: v3(0.75, 0.02, -0.12),
}

/** Legs tucked mid-air. */
export const LEG_JUMP_TUCK: LegPose = {
  hip: v3(-0.95, 0.06, 0.16),
  knee: 1.7,
  ankle: v3(0.3, 0.05, -0.14),
}

/** Legs dangling while hanging from a web line. */
export const LEG_DANGLE: LegPose = {
  hip: v3(-0.32, 0.06, 0.1),
  knee: 0.62,
  ankle: v3(0.28, 0.05, -0.06),
}

/** Sitting on the ground with the knee pulled up. */
export const LEG_SIT_KNEE_UP: LegPose = {
  hip: v3(-2.08, 0.1, 0.22),
  knee: 1.66,
  ankle: v3(0.44, 0.08, -0.2),
}

/** The other leg stretched out in front while sitting. */
export const LEG_SIT_EXTENDED: LegPose = {
  hip: v3(-1.5, 0.12, 0.12),
  knee: 0.2,
  ankle: v3(-0.32, 0.1, 0),
}

/* ------------------------------------------------------------------ */
/* Eye presets (tilt is mirrored per lens by the rig)                  */
/* ------------------------------------------------------------------ */

export const EYE_NEUTRAL: EyePose = { sx: 1, sy: 1, tilt: 0, px: 0, py: 0 }
export const EYE_HAPPY: EyePose = { sx: 1.04, sy: 0.8, tilt: 0.1, px: 0, py: 0.004 }
export const EYE_SURPRISED: EyePose = { sx: 1.14, sy: 1.3, tilt: -0.04, px: 0, py: 0.006 }
export const EYE_FOCUSED: EyePose = { sx: 1.05, sy: 0.66, tilt: 0.16, px: 0, py: -0.002 }
export const EYE_ALERT: EyePose = { sx: 1.08, sy: 0.58, tilt: 0.2, px: 0, py: 0 }
export const EYE_SLEEPY: EyePose = { sx: 1.0, sy: 0.34, tilt: -0.02, px: 0, py: -0.002 }

/* ------------------------------------------------------------------ */
/* Cloning + helpers                                                   */
/* ------------------------------------------------------------------ */

export function cloneArm(a: ArmPose): ArmPose {
  return {
    shoulder: { ...a.shoulder },
    elbow: { ...a.elbow },
    wrist: { ...a.wrist },
    fingers: { ...a.fingers },
    spread: a.spread,
    thumb: { ...a.thumb },
    thumbTip: a.thumbTip,
  }
}

export function cloneLeg(l: LegPose): LegPose {
  return { hip: { ...l.hip }, knee: l.knee, ankle: { ...l.ankle } }
}

export function createIdlePose(): FullPose {
  return {
    root: v3(),
    rootRot: v3(),
    hips: v3(0.02, 0, 0),
    spine: v3(0.03, 0, 0),
    chest: v3(0.02, 0, 0),
    neck: v3(-0.02, 0, 0),
    head: v3(0, 0, 0),
    armL: cloneArm(ARM_RELAXED),
    armR: cloneArm(ARM_RELAXED),
    legL: cloneLeg(LEG_STAND),
    legR: cloneLeg(LEG_STAND),
    eyeL: { ...EYE_NEUTRAL },
    eyeR: { ...EYE_NEUTRAL },
    eyeGlow: 0.6,
  }
}

type AnyRecord = Record<string, unknown>

function isPlainObject(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null
}

/**
 * Tweens every leaf of `partial` into the matching nested objects of `target`.
 * GSAP handles the easing while nested rig channels stay plain data objects.
 */
export function tweenPartial(
  tl: gsap.core.Timeline,
  target: object,
  partial: object,
  duration: number,
  ease = "power2.out",
  position?: number | string,
): void {
  const targetRecord = target as AnyRecord
  const partialRecord = partial as AnyRecord
  const direct: Record<string, unknown> = {}
  const nested: Array<[string, AnyRecord]> = []
  for (const key of Object.keys(partialRecord)) {
    if (key.startsWith("_")) continue
    const value = partialRecord[key]
    if (isPlainObject(value)) nested.push([key, value])
    else direct[key] = value
  }
  if (Object.keys(direct).length > 0) {
    tl.to(target, { ...direct, duration, ease }, position)
  }
  for (const [key, value] of nested) {
    const child = targetRecord[key]
    if (isPlainObject(child)) tweenPartial(tl, child, value, duration, ease, position)
  }
}

/** Tweens the whole body back to the relaxed idle stance. */
export function tweenToIdle(
  tl: gsap.core.Timeline,
  pose: FullPose,
  position: number,
  duration: number,
  ease = "power2.inOut",
): void {
  const idle = createIdlePose()
  tweenPartial(tl, pose as unknown as AnyRecord, idle as unknown as AnyRecord, duration, ease, position)
}
