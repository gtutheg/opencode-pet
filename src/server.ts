import { tool, type Plugin, type PluginModule } from "@opencode-ai/plugin"
import { cleanName } from "./core/pet.ts"
import { card } from "./core/view.ts"
import { load, update } from "./store.ts"
import { setup } from "./v2.ts"

const server: Plugin = async () => ({
  tool: {
    pet_status: tool({
      description: "Show the user's coding pet. Use only when the user asks about the pet.",
      args: {},
      async execute() {
        return card(await load())
      },
    }),
    pet_rename: tool({
      description: "Rename the user's coding pet. Use only when the user asks.",
      args: { name: tool.schema.string() },
      async execute(args) {
        const name = cleanName(args.name)
        if (!name) return "That name is empty."
        await update((pet) => ({ pet: { ...pet, name } }))
        return `The pet is now called ${name}.`
      },
    }),
  },
})

// One module for both hosts: OpenCode 1.x calls `server`, 2.x (the desktop app) calls `setup`.
const plugin: PluginModule & { setup: typeof setup } = { id: "opencode-pet", server, setup }

export default plugin
