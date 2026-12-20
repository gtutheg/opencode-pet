import { tool, type Plugin, type PluginModule } from "@opencode-ai/plugin"
import { care, cleanName, reward, tick, type Activity } from "./core/pet.ts"
import { card } from "./core/view.ts"
import { load, update } from "./store.ts"
import { setup } from "./v2.ts"

const server: Plugin = async ({ client }) => {
  /** Sessions that did real work since they were last idle. */
  const active = new Set<string>()

  // The pet must never break a coding session, so failures are only logged.
  const earn = async (activity: Activity) => {
    try {
      await update((pet, now) => ({ pet: reward(pet, activity, now) }))
    } catch (error) {
      await client.app
        .log({ body: { service: "opencode-pet", level: "warn", message: String(error) } })
        .catch(() => {})
    }
  }

  return {
    "chat.message": async ({ sessionID }) => {
      active.add(sessionID)
    },

    "tool.execute.after": async ({ tool: name, sessionID }) => {
      if (name.startsWith("pet_")) return
      active.add(sessionID)
      await earn("tool")
    },

    event: async ({ event }) => {
      if (event.type === "file.edited") await earn("edit")
      // Pressing Esc is reported as an error too, but nothing went wrong.
      if (event.type === "session.error" && event.properties.error?.name !== "MessageAbortedError")
        await earn("error")
      if (event.type === "session.idle" && active.delete(event.properties.sessionID)) await earn("turn")
    },

    tool: {
      pet_status: tool({
        description: "Show the user's virtual coding pet. Use only when the user asks about the pet.",
        args: {},
        async execute() {
          return card(await load())
        },
      }),
      pet_care: tool({
        description: "Feed, play with, or put the user's virtual pet to nap. Use only when the user asks.",
        args: { action: tool.schema.enum(["feed", "play", "nap"]) },
        async execute({ action }) {
          const result = await update((pet, now) => care(pet, action, now))
          return `${result.message}\n\n${card(result.pet)}`
        },
      }),
      pet_rename: tool({
        description: "Rename the user's virtual pet. Use only when the user asks.",
        args: { name: tool.schema.string() },
        async execute(args) {
          const name = cleanName(args.name)
          if (!name) return "That name is empty."
          await update((pet, now) => ({ pet: { ...tick(pet, now), name } }))
          return `The pet is now called ${name}.`
        },
      }),
    },
  }
}

// One module for both hosts: OpenCode 1.x calls `server`, 2.x (the desktop app) calls `setup`.
const plugin: PluginModule & { setup: typeof setup } = { id: "opencode-pet", server, setup }

export default plugin
