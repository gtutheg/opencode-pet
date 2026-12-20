import type { Species } from "../src/core/pet.ts"
import type { Pose } from "../src/core/pose.ts"

/** What the desktop panel needs to draw one frame. */
export interface Snapshot {
  name: string
  species: Species
  pose: Pose
  caption: string
  place?: { x: number; bottom: number }
  speedPlace?: { x: number; bottom: number }
  hideSong?: boolean
  hideSpeed?: boolean
  /** The pet is in its own window, so the app shows none. */
  overlay?: boolean
  /** What the computer is playing right now. */
  song?: { title: string; artist: string }
  /** Ready-made label such as "42 t/s", by session id. */
  speeds: Record<string, string>
}
