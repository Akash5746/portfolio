import type { GestureName } from "./types"

export type Vec3 = [number, number, number]

/**
 * Arm pose authored for the character's right arm (the arm on the +X side).
 * The left arm renders the same data mirrored, so symmetric poses are shared.
 */
export interface ArmPose {
  shoulder: Vec3
  elbow: Vec3
  wrist: Vec3
  fingers: [number, number, number, number]
  thumb: Vec3
}

export interface CharacterPose {
  right: ArmPose
  left: ArmPose
  head: Vec3
  /** 0..1 — happy squint, brighter glows, wider smile */
  happy: number
  /** 0..1 — brow lift */
  brow: number
}

function arm(
  shoulder: Vec3,
  elbow: Vec3,
  wrist: Vec3,
  curl: number | [number, number, number, number],
  thumb: Vec3,
): ArmPose {
  const fingers: [number, number, number, number] =
    typeof curl === "number" ? [curl, curl, curl, curl] : curl
  return { shoulder, elbow, wrist, fingers, thumb }
}

export function cloneArm(pose: ArmPose): ArmPose {
  return {
    shoulder: [...pose.shoulder] as Vec3,
    elbow: [...pose.elbow] as Vec3,
    wrist: [...pose.wrist] as Vec3,
    fingers: [...pose.fingers] as [number, number, number, number],
    thumb: [...pose.thumb] as Vec3,
  }
}

// Relaxed arms resting beside the torso, palms turned slightly inward.
const IDLE = arm(
  [0.06, 0.0, 0.3],
  [-0.38, 0.0, 0.04],
  [0.06, -0.5, -0.1],
  0.38,
  [0.1, -0.25, -0.45],
)

// Cheerful, slightly lifted arm that balances a gesture on the other side.
const CHEER = arm(
  [0.1, 0.0, 0.46],
  [-0.52, 0.0, 0.08],
  [0.05, -0.45, -0.05],
  0.2,
  [0.0, -0.28, 0.22],
)

// Hand raised beside the head, open palm facing forward.
const WAVE = arm(
  [-0.1, 0.05, 2.42],
  [0.0, 0.0, 0.55],
  [0.0, 0.15, 0.0],
  0.08,
  [0.0, -0.3, 0.3],
)

// Raised arm with the index finger extended (mirrored to point left, at the page).
const POINT = arm(
  [-0.3, 0.12, 2.3],
  [0.0, 0.0, 0.15],
  [0.0, 0.0, 0.0],
  [0.03, 1.45, 1.5, 1.55],
  [0.1, -0.2, -0.9],
)

// Both arms open wide, palms turned up to present content.
const PRESENT = arm(
  [-0.85, 0.0, 0.55],
  [-0.5, 0.0, 0.08],
  [-0.55, -0.1, -0.15],
  0.06,
  [0.0, -0.35, 0.25],
)

// Fist raised with the thumb sticking up along the forearm.
const THUMBS_UP = arm(
  [0.0, 0.1, 2.12],
  [0.0, 0.0, 0.62],
  [0.05, 0.0, -0.1],
  1.55,
  [0.15, -0.1, -1.42],
)

// Palms pressing gently downward while following the page down.
const PRESS_DOWN = arm(
  [-0.35, 0.0, 0.62],
  [-0.45, 0.0, 0.06],
  [-0.6, -0.25, -0.5],
  [0.05, 0.06, 0.08, 0.1],
  [0.0, -0.3, 0.3],
)

// Open hands lifted, palms up, following the page up.
const LIFT_UP = arm(
  [-0.55, 0.0, 0.95],
  [-0.65, 0.0, 0.1],
  [-0.7, -0.2, -0.2],
  0.08,
  [0.0, -0.3, 0.4],
)

export const POSES: Record<GestureName, CharacterPose> = {
  idle: { right: IDLE, left: IDLE, head: [0.02, 0, 0], happy: 0, brow: 0 },
  wave: { right: WAVE, left: CHEER, head: [-0.06, 0.04, -0.12], happy: 1, brow: 1 },
  contact: { right: WAVE, left: CHEER, head: [-0.06, 0.04, -0.12], happy: 1, brow: 1 },
  lookDown: { right: PRESS_DOWN, left: PRESS_DOWN, head: [0.34, 0, 0], happy: 0, brow: 0.3 },
  lookUp: { right: LIFT_UP, left: LIFT_UP, head: [-0.34, 0, 0], happy: 0.2, brow: 0.5 },
  point: { right: IDLE, left: POINT, head: [0.04, -0.38, 0.05], happy: 0.35, brow: 0.6 },
  present: { right: PRESENT, left: PRESENT, head: [0.06, 0, 0.05], happy: 1, brow: 1 },
  thumbsUp: { right: THUMBS_UP, left: CHEER, head: [-0.04, 0, -0.1], happy: 1, brow: 1 },
}
