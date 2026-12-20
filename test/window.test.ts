// Runs the desktop half against a stand-in host: picking the pet up and letting go.
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { test } from "node:test"

// The host's packages exist only inside the desktop app, so stand-ins replace them.
const stubs: Record<string, string> = {
  "@opencode/plugin": "export default { defineWindow: (setup) => setup }",
  "@opencode/ui": `export default new Proxy({ hex: (c) => c }, {
    get: (target, kind) => target[kind] ?? ((props, children) =>
      ({ kind, ...(typeof props === "string" ? { text: props } : props), children: Array.isArray(props) ? props : children })),
  })`,
}
registerHooks({
  resolve: (specifier, context, next) =>
    specifier in stubs ? { url: `stub:${specifier}`, shortCircuit: true } : next(specifier, context),
  load: (url, context, next) =>
    url.startsWith("stub:") ? { format: "module", source: stubs[url.slice(5)]!, shortCircuit: true } : next(url, context),
})

test("the pet can be carried, then returns by parachute or ladder", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1000 })
  const { default: setup } = await import("../gui/init.ts" as string)
  const slots: Record<string, (view: object, props: object) => any> = {}
  const state = { name: "Pixel", species: "cat", pose: "idle", caption: "watching", speeds: {} }
  let version = 0
  setup({
    GetService: (name: string) =>
      name === "Server"
        ? { RpcAsync: async () => ({ ok: true, json: state }) }
        : { Routed: () => ({ id: "s" }), TogglePanel: () => {} },
    CreateSignal: () => ({ Fire: () => version++, Version: () => version }),
    AddPanel: () => {},
    AddCommand: () => {},
    AddSlot: (slot: { at: string; render: (view: object, props: object) => unknown }) => (slots[slot.at] = slot.render),
  })
  await new Promise((resolve) => setImmediate(resolve))

  const view = { Memo: (_: string, __: unknown, build: () => unknown) => build(), Handler: (run: unknown) => run }
  const render = () => slots["window.overlay"]!(view, { width: 1000, height: 700 })
  const node = (key: string) => render().children.find((child: any) => child.key === key)
  const home = node("pet").pin
  // Nothing is written under the floating pet.
  assert.deepEqual(render().children.map((child: any) => child.kind), ["canvas"])

  /** Presses the middle of the picture, then moves it by (dx, dy) and lets go. */
  const drag = (dx: number, dy: number) => {
    node("pet").onPointerDown({ x: 60, y: 60 })
    node("pet").onPointerMove({ x: 60 + dx, y: 60 + dy })
    const held = node("pet").pin
    node("pet").onPointerUp({})
    return held
  }

  // Moving the pointer without holding does nothing.
  node("pet").onPointerMove({ x: 500, y: 500 })
  assert.deepEqual(node("pet").pin, home)

  assert.deepEqual(drag(300, -200), { left: home.left + 300, top: home.top - 200 })
  t.mock.timers.tick(200)
  assert.ok(node("chute"), "a parachute from above")
  t.mock.timers.tick(20_000)
  assert.deepEqual(node("pet").pin, home)
  assert.equal(node("chute"), undefined)

  drag(300, 80)
  t.mock.timers.tick(200)
  assert.ok(node("ladder"), "a ladder from below")
  t.mock.timers.tick(2_800)
  assert.ok(node("chute"), "then down from the middle by parachute")
  assert.equal(node("ladder"), undefined)
  t.mock.timers.tick(20_000)
  assert.deepEqual(node("pet").pin, home)
  assert.equal(node("ladder"), undefined)

  // It cannot be carried out of the window.
  assert.deepEqual(drag(5000, -5000).top, 0)
})
