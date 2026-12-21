// Pure pet logic for the DeepSeek Harness adapter. No Node or DSH imports here:
// the host half feeds it events and the browser half only sees its snapshots.

/** Keep in sync with SPECIES in src/core/pet.ts (built-ins plus imported sheets). */
export const SPECIES = ["chameleon", "octopus", "fox", "cat", "dragon", "hex", "anime", "anna", "mochi"]
export const NAME_LIMIT = 16
export const HOLD = { error: 8_000, success: 6_000 }

const RATE_LIMIT = /too many requests|rate.?limit|\b429\b/i
const CHARS_PER_TOKEN = 4
const MINIMUM = 300
const STALE = 2_000

export function cleanName(value) {
  if (typeof value !== "string") return undefined
  const name = [...value.replace(/\p{C}/gu, "").trim()].slice(0, NAME_LIMIT).join("").trim()
  return name || undefined
}

export function normalizePet(input) {
  const raw = typeof input === "object" && input !== null ? input : {}
  return {
    version: 1,
    name: cleanName(raw.name) ?? "Pixel",
    species: SPECIES.includes(raw.species) ? raw.species : "cat",
  }
}

function errorMessage(error) {
  if (typeof error === "string" && error.trim()) return error
  if (error && typeof error === "object") {
    for (const key of ["message", "reason", "code"]) {
      if (typeof error[key] === "string" && error[key].trim()) return error[key]
    }
  }
  return "Something went wrong"
}

export function caption(pose, problem) {
  if (pose === "work") return "bug hunting…"
  if (pose === "think") return "thinking…"
  if (pose === "error") {
    const text = problem?.replace(/[\p{C}\s]+/gu, " ").trim()
    if (!text) return "PANIC!"
    const labelled = `${RATE_LIMIT.test(text) ? "⏳ Rate limit" : "⚠ Error"}: ${text}`
    return labelled.length > 90 ? `${labelled.slice(0, 89)}…` : labelled
  }
  if (pose === "success") return "SUCCESS!"
  return "watching"
}

/**
 * The small state machine behind the DSH pet. DSH events call the methods
 * below; `snapshot()` is what the always-on-top browser overlay polls.
 */
export function createBrain(now = () => Date.now()) {
  let pet = normalizePet(undefined)
  const running = new Set()
  let tools = 0
  /** A short-lived reaction: success after a finished turn, or panic after an error. */
  let flash
  /** Live model streams by attempt id, for the token-speed estimate. */
  const streams = new Map()
  let lastSpeed

  const speedLabel = (at) => {
    const live = [...streams.values()].filter((s) => at - s.last < STALE && s.last - s.first >= MINIMUM).at(-1)
    if (live) return `~${Math.round((live.chars / CHARS_PER_TOKEN / (live.last - live.first)) * 1000)} t/s`
    return lastSpeed === undefined ? "– t/s" : `${Math.round(lastSpeed)} t/s`
  }

  return {
    getPet() {
      return { ...pet }
    },

    /** Load saved identity without touching live activity. */
    restore(input) {
      pet = normalizePet(input)
    },

    rename(name) {
      const clean = cleanName(name)
      if (!clean) return false
      pet = { ...pet, name: clean }
      return true
    },

    choose(species) {
      if (!SPECIES.includes(species)) return false
      pet = { ...pet, species }
      return true
    },

    agentStatus(id, status, at = now()) {
      if (status === "running") {
        running.add(id)
        if (flash?.pose === "success") flash = undefined
        return
      }
      if (!running.delete(id)) return
      if (running.size > 0 || tools > 0) return
      if (flash?.pose === "error" && flash.until > at) return
      flash = { pose: "success", until: at + HOLD.success, at }
    },

    toolStart(name, at = now()) {
      if (name.startsWith("pet_")) return false
      tools++
      if (flash?.pose === "success") flash = undefined
      return true
    },

    toolEnd(name, at = now()) {
      if (name.startsWith("pet_")) return
      tools = Math.max(0, tools - 1)
      if (tools > 0 || running.size > 0) return
      if (flash?.pose === "error" && flash.until > at) return
      flash = { pose: "success", until: at + HOLD.success, at }
    },

    error(error, at = now()) {
      flash = { pose: "error", until: at + HOLD.error, message: errorMessage(error), at }
    },

    /** Streamed text or reasoning: evidence that the model is answering again. */
    delta(attempt, text, reasoning = false, at = now()) {
      if (!text) return
      let stream = streams.get(attempt)
      if (stream) streams.delete(attempt)
      else stream = { first: at, last: at, chars: 0, reasoned: false }
      stream.last = at
      stream.chars += text.length
      stream.reasoned ||= reasoning
      streams.set(attempt, stream)
      while (streams.size > 32) streams.delete(streams.keys().next().value)
      if (flash?.pose === "error") flash = undefined
    },

    usage(attempt, usage) {
      const stream = streams.get(attempt)
      if (stream) stream.usage = usage
    },

    end(attempt, kind, at = now()) {
      const stream = streams.get(attempt)
      if (!stream) return
      streams.delete(attempt)
      if (kind === "abandoned" || !stream.usage) return
      const tokens = (stream.usage.outputTokens ?? 0) + (stream.reasoned ? (stream.usage.reasoningTokens ?? 0) : 0)
      const elapsed = stream.last - stream.first
      if (tokens > 0 && elapsed >= MINIMUM) lastSpeed = (tokens * 1000) / elapsed
    },

    snapshot(at = now()) {
      if (flash && flash.until <= at) flash = undefined
      let pose
      if (flash) pose = flash.pose
      else if (tools > 0) pose = "work"
      else if (running.size > 0) pose = "think"
      else pose = "idle"
      return {
        version: 1,
        name: pet.name,
        species: pet.species,
        pose,
        caption: caption(pose, flash?.message),
        speed: speedLabel(at),
        activeTools: tools,
        activeAgents: running.size,
        at,
      }
    },
  }
}
