import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Readable } from "node:stream"
import { after, test } from "node:test"
// The DSH halves are plain JavaScript by design: DSH loads them without a build step.
// @ts-ignore
import { caption, createBrain, HOLD, normalizePet } from "../dsh/core.js"
// @ts-ignore
import { apply, ROUTE, statePath } from "../dsh/index.js"

const root = await mkdtemp(join(tmpdir(), "pet-dsh-"))
after(() => rm(root, { recursive: true, force: true }))

test("DSH pet identity accepts imported sheet characters and cleans names", () => {
  assert.deepEqual(normalizePet({ name: "\u001b[31mMochi\u0007", species: "mochi" }), { version: 1, name: "[31mMochi", species: "mochi" })
  assert.deepEqual(normalizePet({ name: "   ", species: "shark" }), { version: 1, name: "Pixel", species: "cat" })
  assert.equal(normalizePet({ name: "x".repeat(40), species: "fox" }).name.length, 16)
  assert.match(caption("error", "Too many requests."), /^⏳ Rate limit:/)
  assert.equal(caption("work"), "bug hunting…")
})

test("DSH agent and tool events drive every live pose", () => {
  let clock = 1_000
  const brain = createBrain(() => clock)
  assert.equal(brain.snapshot().pose, "idle")
  assert.equal(brain.snapshot().caption, "watching")
  assert.equal(brain.snapshot().speed, "– t/s")

  brain.agentStatus("session-a", "running", clock)
  assert.equal(brain.snapshot().pose, "think")
  brain.toolStart("bash", clock)
  assert.equal(brain.snapshot().pose, "work")
  // Nested or parallel tools keep it working until the last one ends.
  brain.toolStart("read", clock)
  brain.toolEnd("bash", clock)
  assert.equal(brain.snapshot().pose, "work")
  brain.toolEnd("read", clock)
  assert.equal(brain.snapshot().pose, "think")
  clock += 100
  brain.agentStatus("session-a", "idle", clock)
  assert.equal(brain.snapshot().pose, "success")
  assert.equal(brain.snapshot().activeAgents, 0)
  clock += HOLD.success + 1
  assert.equal(brain.snapshot().pose, "idle")
})

test("DSH errors panic, streamed output recovers, and token speed is measured", () => {
  let clock = 0
  const brain = createBrain(() => clock)
  brain.agentStatus("s", "running", clock)
  brain.error({ message: "Too many requests." }, clock + 10)
  assert.equal(brain.snapshot(clock + 11).pose, "error")
  assert.match(brain.snapshot(clock + 11).caption, /^⏳ Rate limit: Too many requests\./)
  // Reasoning that arrives after a retry ends the panic and still counts for speed.
  clock = 500
  brain.delta("attempt-1", "x".repeat(200), true, clock)
  assert.equal(brain.snapshot(clock).pose, "think")
  clock = 1_500
  brain.delta("attempt-1", "x".repeat(200), true, clock)
  assert.equal(brain.snapshot(clock).speed, "~100 t/s")
  brain.usage("attempt-1", { outputTokens: 90, reasoningTokens: 0 })
  brain.end("attempt-1", "committed", clock)
  assert.equal(brain.snapshot(clock + 5).speed, "90 t/s")
  // Without recovery the panic expires on its own.
  brain.error("boom", clock)
  assert.equal(brain.snapshot(clock + HOLD.error + 1).pose, "think")
})

function reply() {
  const state = { status: 0, headers: {} as Record<string, string>, body: "" }
  return {
    state,
    setHeader(name: string, value: string) {
      state.headers[name.toLowerCase()] = value
    },
    writeHead(status: number, headers: Record<string, string>) {
      state.status = status
      Object.assign(state.headers, headers)
    },
    end(text?: string) {
      state.body = text ?? ""
    },
  }
}

function request(method: string, body?: unknown) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as Readable & { method: string }
  req.method = method
  return req
}

test("the DSH host serves snapshots, applies picker actions and persists the chosen pet", async () => {
  const file = join(root, "dsh.json")
  process.env.OPENCODE_PET_DSH_STATE = file
  process.env.OPENCODE_PET_DSH_NATIVE = "0"
  assert.equal(statePath(), file)
  const events: Record<string, Function[]> = {}
  const routes: any[] = []
  const disposers: Function[] = []
  const ctx = {
    on(name: string, listener: Function) {
      ;(events[name] ??= []).push(listener)
      return () => {}
    },
    effect(run: Function) {
      const dispose = run()
      if (typeof dispose === "function") disposers.push(dispose)
    },
    webServer: {
      register(route: object) {
        routes.push(route)
        return () => {}
      },
    },
  }
  apply(ctx)
  assert.equal(routes.length, 1)
  assert.equal(routes[0].path, ROUTE)
  const call = async (method: string, body?: unknown) => {
    const res = reply()
    await routes[0].handler(request(method, body), res)
    return { status: res.state.status, body: res.state.body ? JSON.parse(res.state.body) : undefined }
  }
  assert.equal((await call("GET")).body.species, "cat")
  events["agent/status"]![0]({ agent: { id: "s1" }, status: "running" })
  let during = ""
  const wrapped = await events["tools/execute"]![0]({ name: "bash" }, async () => {
    during = (await call("GET")).body.pose
    return { isError: false, value: "ok" }
  })
  assert.deepEqual(wrapped, { isError: false, value: "ok" })
  assert.equal(during, "work")
  assert.equal((await call("GET")).body.pose, "think")
  events["agent/status"]![0]({ agent: { id: "s1" }, status: "idle" })
  assert.equal((await call("GET")).body.pose, "success")

  const picked = await call("POST", { action: "species", species: "mochi" })
  assert.equal(picked.status, 200)
  assert.equal(picked.body.species, "mochi")
  const renamed = await call("POST", { action: "rename", name: "  Mochi  " })
  assert.equal(renamed.body.name, "Mochi")
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { version: 1, name: "Mochi", species: "mochi" })
  assert.equal((await call("POST", { action: "species", species: "shark" })).status, 400)
  assert.equal((await call("POST", { action: "rename", name: "   " })).status, 400)
  assert.equal((await call("DELETE")).status, 405)
  delete process.env.OPENCODE_PET_DSH_STATE
  delete process.env.OPENCODE_PET_DSH_NATIVE
  for (const dispose of disposers) dispose()
})
