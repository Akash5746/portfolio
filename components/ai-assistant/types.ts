export type GestureName =
  | "idle"
  | "wave"
  | "contact"
  | "lookDown"
  | "lookUp"
  | "point"
  | "present"
  | "thumbsUp"

/**
 * Mutable control block owned by the overlay and read every frame by the 3D character.
 * Keeping it in a ref avoids re-rendering the WebGL tree while the visitor scrolls.
 */
export interface AssistantInput {
  gesture: GestureName
  gestureId: number
  dwell: boolean
  pointer: { x: number; y: number }
  reducedMotion: boolean
}
