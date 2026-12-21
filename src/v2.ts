// Server part for OpenCode 2.x, which the desktop app runs.
import type { Snapshot } from "../gui/snapshot.ts"
import { cleanName, cleanPlace, SPECIES, type Species } from "./core/pet.ts"
import { poseAt, problemAt, rest, step, type Pose, type Signal } from "./core/pose.ts"
import { measureSession, sessionLabel, type Meters } from "./core/speed.ts"
import { caption, card } from "./core/view.ts"
import { playing, stopMusic } from "./music.ts"
import { startOverlay } from "./overlay.ts"
import type { OverlaySettings } from "./overlay.ts"
import { load, update } from "./store.ts"

// The slice of the 2.x plugin context used here. Declared locally because
// installing `@opencode/plugin` next to the 1.x packages breaks peer resolution.
interface ToolInfo {
  name: string
  description: string
  input: object
  execute(input: unknown): Promise<{ content: string }>
}
interface ToolEvent {
  tool: string
  sessionID: string
}
export interface Context {
  rpc: { register(definition: object, handlers: Record<string, (input: unknown) => Promise<object>>): Promise<unknown> }
  tool: {
    transform(edit: (editor: { add(tool: ToolInfo): void }) => void): Promise<unknown>
    hook(name: "execute.before", run: (event: ToolEvent) => void | Promise<void>): Promise<unknown>
  }
  event: { subscribe(options: { signal: AbortSignal }): AsyncIterable<{ id: string; type: string; created: number; data?: unknown }> }
}

/** Streamed output of a model step; `true` marks reasoning. */
const DELTAS: Record<string, boolean> = {
  "session.text.delta": false,
  "session.reasoning.delta": true,
  "session.tool.input.delta": false,
}

// The host runs one instance per project in one process, so these are shared.
let activity = rest
let meters: Meters = new Map()
const seen = new Set<string>()
/** The session whose speed was measured last, for the window that follows no tab. */
let latest = ""
/** One window for all instances; closed when the last of them goes. */
let overlay: (() => void) | undefined
let instances = 0

function openOverlay() {
  return startOverlay({
    hostNames: ["OpenCode"],
    async settings(): Promise<OverlaySettings> {
      const pet = await load()
      return { pinned: pet.overlayUnpinned !== true, focusOnly: pet.overlayFocusOnly === true }
    },
    async updateSettings(patch) {
      await update((pet) => {
        const next = { ...pet }
        if (patch.pinned !== undefined) {
          if (patch.pinned) delete next.overlayUnpinned
          else next.overlayUnpinned = true
        }
        if (patch.focusOnly !== undefined) {
          if (patch.focusOnly) next.overlayFocusOnly = true
          else delete next.overlayFocusOnly
        }
        return { pet: next }
      })
    },
    async view() {
      const pet = await load()
      if (!pet.overlay) return undefined
      const state = await snapshot()
      return {
        ...state,
        speed: state.speeds[latest] ?? "– t/s",
        windowPlace: pet.windowPlace,
        windowSpeedPlace: pet.windowSpeedPlace,
      }
    },
    save(target, place) {
      const key = target === "pet" ? "windowPlace" : "windowSpeedPlace"
      void update((pet) => ({ pet: { ...pet, [key]: place } })).catch(() => {})
    },
  })
}

const signal = (next: Signal) => (activity = step(activity, next, Date.now()))

/** True the first time an event is offered; several instances may receive it. */
function first(id: string) {
  if (seen.has(id)) return false
  seen.add(id)
  if (seen.size > 5000) seen.delete(seen.values().next().value!)
  return true
}

export async function snapshot(listen: () => Snapshot["song"] = playing): Promise<Snapshot> {
  const pet = await load()
  const pose = poseAt(activity, Date.now())
  const song = listen()
  return {
    name: pet.name,
    species: pet.species,
    // Left out when unset: the host rejects `undefined` as not being JSON.
    ...(pet.place && { place: pet.place }),
    ...(pet.speedPlace && { speedPlace: pet.speedPlace }),
    ...(song && { song }),
    ...(pet.hideSong && { hideSong: true }),
    ...(pet.hideSpeed && { hideSpeed: true }),
    ...(pet.overlay && { overlay: true }),
    pose,
    caption: caption(pose, problemAt(activity, Date.now())),
    speeds: Object.fromEntries([...meters.keys()].map((id) => [id, sessionLabel(meters, id, Date.now())])),
  }
}

async function choose(species: Species) {
  await update((pet) => ({ pet: { ...pet, species } }))
  return { ok: true, message: `Your pet is now a ${species}.` }
}

async function move(target: "pet" | "speed", spot: unknown) {
  const place = cleanPlace(spot)
  if (place) await update((pet) => ({ pet: { ...pet, [target === "pet" ? "place" : "speedPlace"]: place } }))
  return { ok: Boolean(place), message: "" }
}

type Toggle = "song" | "speed" | "overlay"

async function toggle(what: Toggle) {
  const key = ({ song: "hideSong", speed: "hideSpeed", overlay: "overlay" } as const)[what]
  await update((pet) => ({ pet: { ...pet, [key]: !pet[key] } }))
  return { ok: true, message: "" }
}

const object = (properties: Record<string, unknown> = {}) => ({
  type: "object" as const,
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

export async function setup(ctx: Context) {
  await ctx.rpc.register(
    {
      id: "opencode-pet",
      methods: {
        state: { input: object(), output: { type: "object" } },
        species: { input: object({ species: { enum: [...SPECIES] } }), output: { type: "object" } },
        toggle: { input: object({ what: { enum: ["song", "speed", "overlay"] } }), output: { type: "object" } },
        place: {
          input: object({ target: { enum: ["pet", "speed"] }, x: { type: "number" }, bottom: { type: "number" } }),
          output: { type: "object" },
        },
      },
      events: {},
    },
    {
      state: async () => ({ ...(await snapshot()) }),
      species: async (input) => choose((input as { species: Species }).species),
      toggle: async (input) => toggle((input as { what: Toggle }).what),
      place: async (input) => move((input as { target: "pet" | "speed" }).target, input),
    },
  )

  await ctx.tool.transform((editor) => {
    editor.add({
      name: "pet_status",
      description: "Show the user's virtual coding pet. Use only when the user asks about the pet.",
      input: object(),
      execute: async () => ({ content: card(await load()) }),
    })
    editor.add({
      name: "pet_rename",
      description: "Rename the user's virtual pet. Use only when the user asks.",
      input: object({ name: { type: "string" } }),
      execute: async (input) => {
        const name = cleanName((input as { name: unknown }).name)
        if (!name) return { content: "That name is empty." }
        await update((pet) => ({ pet: { ...pet, name } }))
        return { content: `The pet is now called ${name}.` }
      },
    })
  })

  await ctx.tool.hook("execute.before", (event) => {
    if (event.tool.startsWith("pet_")) return
    signal({ type: "tool", session: event.sessionID })
  })

  overlay ??= openOverlay()
  instances++

  const abort = new AbortController()
  const listen = async () => {
    for await (const event of ctx.event.subscribe({ signal: abort.signal })) {
      const reasoning = DELTAS[event.type]
      const relevant =
        reasoning !== undefined ||
        event.type.startsWith("session.execution.") ||
        event.type === "session.reasoning.started" ||
        event.type === "session.step.ended" ||
        event.type === "session.retry.scheduled"
      if (!relevant || !first(event.id)) continue
      if (reasoning !== undefined) {
        const { sessionID, assistantMessageID: message, delta: text } = event.data as {
          sessionID: string
          assistantMessageID: string
          delta: string
        }
        latest = sessionID
        meters = measureSession(meters, sessionID, { type: "delta", message, text, reasoning, at: event.created })
        signal({ type: "recovered", session: sessionID })
        continue
      }
      if (event.type === "session.step.ended") {
        const { sessionID, assistantMessageID: message, tokens } = event.data as {
          sessionID: string
          assistantMessageID: string
          tokens: { output: number; reasoning: number }
        }
        const { output, reasoning: thought } = tokens
        latest = sessionID
        meters = measureSession(meters, sessionID, { type: "done", message, output, reasoning: thought, at: event.created })
        continue
      }
      const { sessionID: session, error, at } = event.data as { sessionID: string; error?: { message?: string }; at?: number }
      if (event.type === "session.retry.scheduled") {
        signal({ type: "retry", session, message: error?.message ?? "Retrying…", until: at ?? Date.now() })
      }
      if (event.type === "session.execution.started") signal({ type: "busy", session })
      if (event.type === "session.reasoning.started") signal({ type: "think", session })
      if (event.type === "session.execution.succeeded") signal({ type: "idle", session })
      if (event.type === "session.execution.failed") signal({ type: "error", session, message: error?.message })
      if (event.type === "session.execution.interrupted") signal({ type: "stop", session })
    }
  }
  void listen().catch((error) => {
    if (!abort.signal.aborted) console.warn(`opencode-pet: ${error}`)
  })

  return () => {
    abort.abort()
    stopMusic()
    if (--instances > 0) return
    overlay?.()
    overlay = undefined
  }
}
