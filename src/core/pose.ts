// What the pet is doing right now, derived from session activity. Pure.

export type Pose = "idle" | "work" | "think" | "error" | "success"

export type Signal =
  /** `stop` ends a session without celebrating, e.g. when the user interrupts. */
  | { type: "busy" | "tool" | "think" | "idle" | "stop"; session: string }
  | { type: "error"; session?: string; message?: string }
  /** The request failed and will be tried again at `until`. */
  | { type: "retry"; session: string; message: string; until: number }
  /** Output is arriving again, so an earlier problem of this session is over. */
  | { type: "recovered"; session: string }

export interface Activity {
  /** What each running session is doing. */
  running: ReadonlyMap<string, "work" | "think">
  /** A short reaction that overrides the running pose until it expires. */
  flash?: { pose: "error" | "success"; until: number; message?: string; session?: string }
}

export const HOLD = { error: 8_000, success: 6_000 }

export const rest: Activity = { running: new Map() }

export function step(activity: Activity, signal: Signal, now: number): Activity {
  const running = new Map(activity.running)

  if (signal.type === "error") {
    if (signal.session) running.delete(signal.session)
    const flash = { pose: "error", until: now + HOLD.error, message: signal.message, session: signal.session } as const
    return { running, flash }
  }

  if (signal.type === "retry") {
    // Stay panicked for the whole wait, which can be far longer than a reaction.
    const until = Math.max(now + HOLD.error, signal.until + 2_000)
    running.set(signal.session, "think")
    return { running, flash: { pose: "error", until, message: signal.message, session: signal.session } }
  }

  if (signal.type === "recovered") {
    const over = activity.flash?.pose === "error" && activity.flash.session === signal.session
    return over ? { ...activity, flash: undefined } : activity
  }

  if (signal.type === "stop") {
    running.delete(signal.session)
    return { ...activity, running }
  }

  if (signal.type === "idle") {
    if (!running.delete(signal.session)) return activity
    const panicking = activity.flash?.pose === "error" && activity.flash.until > now
    // Celebrate only when the last session finishes, not after each subagent.
    if (running.size > 0 || panicking) return { ...activity, running }
    return { running, flash: { pose: "success", until: now + HOLD.success } }
  }

  if (signal.type === "tool") running.set(signal.session, "work")
  else if (signal.type === "think") running.set(signal.session, "think")
  else if (!running.has(signal.session)) running.set(signal.session, "think")
  // New work ends a celebration, but never cuts a panic short.
  return { running, flash: activity.flash?.pose === "error" ? activity.flash : undefined }
}

export function poseAt(activity: Activity, now: number): Pose {
  if (activity.flash && activity.flash.until > now) return activity.flash.pose
  const running = [...activity.running.values()]
  if (running.includes("work")) return "work"
  return running.length > 0 ? "think" : "idle"
}

/** The error text to show while the pet panics. */
export function problemAt(activity: Activity, now: number): string | undefined {
  return activity.flash && activity.flash.until > now ? activity.flash.message : undefined
}
