import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { operations } from "../gui/art/canvas.ts"
import { draw } from "../gui/art/characters.ts"
import { ACTIVITIES } from "../gui/art/idle.ts"
import { SPECIES } from "../src/core/pet.ts"
import { setup, snapshot } from "../src/v2.ts"

const root = await mkdtemp(join(tmpdir(), "pet-v2-"))
process.env.OPENCODE_PET_STATE = join(root, "pet.json")
after(() => rm(root, { recursive: true, force: true }))

test("every frame fits the desktop canvas budget", () => {
  for (const species of SPECIES) {
    for (const pose of ["idle", "work", "think", "error", "success"] as const) {
      const ops = ACTIVITIES.map((a) => operations(draw(species, pose, 0.3, a))).reduce((a, b) => (b.length > a.length ? b : a))
      assert.ok(ops.length > 10 && ops.length < 2048)
      assert.ok(ops.reduce((sum, op) => sum + (op.kind === "polygon" ? op.points.length : 4), 0) < 16384)
    }
  }
})

test("the 2.x server follows the session and measures its speed", async () => {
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
        yield* queue
        drained()
      },
    },
  }
  await setup(context as never)
  await done
  const state = await snapshot(() => undefined)
  assert.equal(state.pose, "success")
  // The labels can be switched off and on again.
  await methods.toggle({ what: "speed" })
  assert.equal((await snapshot(() => undefined)).hideSpeed, true)
  await methods.toggle({ what: "speed" })
  assert.equal((await snapshot(() => undefined)).hideSpeed, undefined)
  // The host refuses a reply with an `undefined` anywhere in it.
  assert.deepStrictEqual(state, JSON.parse(JSON.stringify(state)))
  // 80 tokens in 2 s; the reasoning was never streamed, so it is not counted.
  assert.deepEqual(state.speeds, { s: "40 t/s" })
})
