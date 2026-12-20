import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { operations } from "../gui/art/canvas.ts"
import { draw } from "../gui/art/characters.ts"
import { SPECIES } from "../src/core/pet.ts"
import { setup } from "../src/v2.ts"

const root = await mkdtemp(join(tmpdir(), "pet-v2-"))
process.env.OPENCODE_PET_STATE = join(root, "pet.json")
after(() => rm(root, { recursive: true, force: true }))

test("every frame fits the desktop canvas budget", () => {
  for (const species of SPECIES) {
    for (const pose of ["idle", "work", "think", "error", "success"] as const) {
      const ops = operations(draw(species, pose, 0.3))
      assert.ok(ops.length > 10 && ops.length < 2048)
      assert.ok(ops.reduce((sum, op) => sum + (op.kind === "polygon" ? op.points.length : 4), 0) < 16384)
    }
  }
})

test("the 2.x server rewards work and follows the session", async () => {
  const hooks: Record<string, (event: any) => unknown> = {}
  let methods: any
  const queue = [
    { id: "1", type: "session.execution.started", data: { sessionID: "s" } },
    { id: "d1", type: "session.text.delta", created: 1000, data: { sessionID: "s", assistantMessageID: "m", delta: "Hello" } },
    { id: "d2", type: "session.text.delta", created: 3000, data: { sessionID: "s", assistantMessageID: "m", delta: " world" } },
    { id: "e", type: "session.step.ended", created: 3000, data: { sessionID: "s", assistantMessageID: "m", tokens: { output: 80, reasoning: 30 } } },
    { id: "2", type: "session.execution.succeeded", data: { sessionID: "s" } },
    { id: "2", type: "session.execution.succeeded", data: { sessionID: "s" } },
  ]
  let drained!: () => void
  const done = new Promise<void>((resolve) => (drained = resolve))
  const context = {
    rpc: { register: async (_: unknown, handlers: unknown) => (methods = handlers) },
    tool: {
      transform: async () => {},
      hook: async (name: string, callback: (event: any) => unknown) => (hooks[name] = callback),
    },
    event: {
      async *subscribe() {
        await hooks["execute.before"]!({ tool: "edit", sessionID: "s" })
        await hooks["execute.after"]!({ tool: "edit", sessionID: "s", status: "completed" })
        yield* queue
        drained()
      },
    },
  }
  await setup(context as never)
  await done
  const state = await methods.state({})
  assert.equal(state.pose, "success")
  // tool 1 + edit 2 + turn 10, and the repeated event counted once.
  assert.equal(state.xp, 13)
  assert.equal(state.food, 4)
  // 80 tokens in 2 s; the reasoning was never streamed, so it is not counted.
  assert.deepEqual(state.speeds, { s: "40 t/s" })
})
