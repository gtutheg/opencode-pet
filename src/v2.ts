// Server part for OpenCode 2.x, which the desktop app runs.
import type { Snapshot } from "../gui/snapshot.ts"
import { care, cleanName, levelOf, reward, SPECIES, stageOf, tick, xpForLevel, type Activity, type Care, type Species } from "./core/pet.ts"
import { poseAt, problemAt, rest, step, type Pose, type Signal } from "./core/pose.ts"
import { measureSession, sessionLabel, type Meters } from "./core/speed.ts"
import { caption, card } from "./core/view.ts"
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
  status?: "completed" | "error"
}
export interface Context {
  rpc: { register(definition: object, handlers: Record<string, (input: unknown) => Promise<object>>): Promise<unknown> }
  tool: {
    transform(edit: (editor: { add(tool: ToolInfo): void }) => void): Promise<unknown>
    hook(name: "execute.before" | "execute.after", run: (event: ToolEvent) => void | Promise<void>): Promise<unknown>
  }
  event: { subscribe(options: { signal: AbortSignal }): AsyncIterable<{ id: string; type: string; created: number; data?: unknown }> }
}

/** Streamed output of a model step; `true` marks reasoning. */
const DELTAS: Record<string, boolean> = {
  "session.text.delta": false,
  "session.reasoning.delta": true,
  "session.tool.input.delta": false,
}

const EDITS = ["edit", "write", "patch", "apply_patch"]

// The host runs one instance per project in one process, so these are shared.
let activity = rest
let meters: Meters = new Map()
const seen = new Set<string>()
const worked = new Set<string>()

const signal = (next: Signal) => (activity = step(activity, next, Date.now()))

/** True the first time an event is offered; several instances may receive it. */
function first(id: string) {
  if (seen.has(id)) return false
  seen.add(id)
  if (seen.size > 5000) seen.delete(seen.values().next().value!)
  return true
}

// The pet must never break a coding session, so failures are only logged.
async function earn(kind: Activity) {
  try {
    await update((pet, now) => ({ pet: reward(pet, kind, now) }))
  } catch (error) {
    console.warn(`opencode-pet: ${error}`)
  }
}

export async function snapshot(): Promise<Snapshot> {
  const pet = await load()
  const level = levelOf(pet.xp)
  const pose = poseAt(activity, Date.now())
  return {
    name: pet.name,
    species: pet.species,
    level,
    stage: stageOf(level),
    pose,
    caption: caption(pet, pose, problemAt(activity, Date.now())),
    fullness: Math.round(pet.fullness),
    energy: Math.round(pet.energy),
    happiness: Math.round(pet.happiness),
    food: pet.food,
    xp: Math.floor(pet.xp - xpForLevel(level)),
    xpNext: xpForLevel(level + 1) - xpForLevel(level),
    speeds: Object.fromEntries([...meters.keys()].map((id) => [id, sessionLabel(meters, id, Date.now())])),
  }
}

async function act(action: Care) {
  const result = await update((pet, now) => care(pet, action, now))
  return { ok: result.ok, message: result.message }
}

async function choose(species: Species) {
  await update((pet, now) => ({ pet: { ...tick(pet, now), species } }))
  return { ok: true, message: `Your pet is now a ${species}.` }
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
        care: { input: object({ action: { enum: ["feed", "play", "nap"] } }), output: { type: "object" } },
        species: { input: object({ species: { enum: [...SPECIES] } }), output: { type: "object" } },
      },
      events: {},
    },
    {
      state: async () => ({ ...(await snapshot()) }),
      care: async (input) => act((input as { action: Care }).action),
      species: async (input) => choose((input as { species: Species }).species),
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
      name: "pet_care",
      description: "Feed, play with, or put the user's virtual pet to nap. Use only when the user asks.",
      input: object({ action: { type: "string", enum: ["feed", "play", "nap"] } }),
      execute: async (input) => ({ content: (await act((input as { action: Care }).action)).message }),
    })
    editor.add({
      name: "pet_rename",
      description: "Rename the user's virtual pet. Use only when the user asks.",
      input: object({ name: { type: "string" } }),
      execute: async (input) => {
        const name = cleanName((input as { name: unknown }).name)
        if (!name) return { content: "That name is empty." }
        await update((pet, now) => ({ pet: { ...tick(pet, now), name } }))
        return { content: `The pet is now called ${name}.` }
      },
    })
  })

  await ctx.tool.hook("execute.before", (event) => {
    if (event.tool.startsWith("pet_")) return
    worked.add(event.sessionID)
    signal({ type: "tool", session: event.sessionID })
  })
  await ctx.tool.hook("execute.after", async (event) => {
    if (event.tool.startsWith("pet_")) return
    await earn("tool")
    if (event.status === "completed" && EDITS.includes(event.tool)) await earn("edit")
  })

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
        meters = measureSession(meters, sessionID, { type: "done", message, output, reasoning: thought, at: event.created })
        continue
      }
      const { sessionID: session, error, at } = event.data as { sessionID: string; error?: { message?: string }; at?: number }
      if (event.type === "session.retry.scheduled") {
        signal({ type: "retry", session, message: error?.message ?? "Retrying…", until: at ?? Date.now() })
      }
      if (event.type === "session.execution.started") signal({ type: "busy", session })
      if (event.type === "session.reasoning.started") signal({ type: "think", session })
      if (event.type === "session.execution.succeeded") {
        signal({ type: "idle", session })
        // Only a turn that used a tool earns food.
        if (worked.delete(session)) await earn("turn")
      }
      if (event.type === "session.execution.failed") {
        signal({ type: "error", session, message: error?.message })
        await earn("error")
      }
      if (event.type === "session.execution.interrupted") {
        signal({ type: "stop", session })
        worked.delete(session)
      }
    }
  }
  void listen().catch((error) => {
    if (!abort.signal.aborted) console.warn(`opencode-pet: ${error}`)
  })

  return () => abort.abort()
}
