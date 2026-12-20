// Desktop half: draws the pet and talks to the server part over RPC.
import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { operations } from "./art/canvas.ts"
import { draw } from "./art/characters.ts"
import type { Snapshot } from "./snapshot.ts"

const RPC = "opencode-pet"
const LOOP = 1800
const FRAME = 80
const POLL = 1000

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Layout = ctx.GetService("Layout")
  const changed = ctx.CreateSignal()
  let pet: Snapshot | undefined
  let notice = ""
  let lastRender = 0
  let lastPoll = 0

  async function call(method: string, input: object = {}) {
    const response = await Server.RpcAsync(RPC, method, input)
    if (!response.ok) {
      notice = response.error ?? "The pet server is not reachable."
      return undefined
    }
    return response.json?.output ?? response.json
  }

  async function refresh() {
    lastPoll = Date.now()
    const next = await call("state")
    if (next) {
      pet = next as Snapshot
      changed.Fire()
    }
  }

  async function act(method: "care" | "species", input: object) {
    const result = await call(method, input)
    if (result?.message) notice = result.message
    await refresh()
  }

  // Animate only while something is on screen; otherwise just keep the data fresh.
  setInterval(() => {
    const now = Date.now()
    if (now - lastPoll >= POLL) void refresh()
    if (now - lastRender < POLL * 2) changed.Fire()
  }, FRAME)
  void refresh()

  const portrait = (current: Snapshot, size: number) =>
    ui.canvas({
      w: size,
      h: size,
      viewBox: [100, 100],
      label: `${current.name}, ${current.caption}`,
      shapes: operations(draw(current.species, current.pose, (Date.now() % LOOP) / LOOP), (hex) => ui.hex(hex)),
    })

  const bar = (label: string, value: number, tone: "success" | "accent" | "warning") =>
    ui.row({ gap: 8, align: "center", w: "full" }, [
      ui.text(label, { size: 12, color: "text-weak", w: 72 }),
      ui.progressBar({ value, max: 100, tone, height: 6, grow: 1 }),
    ])

  const button = (view: any, text: string, action: string) =>
    ui.button({ text, size: "small", onPress: view.Handler(() => void act("care", { action })) })

  ctx.AddPanel({
    id: "main",
    title: "Pet",
    description: "Your coding companion",
    render: (view) => {
      lastRender = Date.now()
      return view.Memo("pet", `${changed.Version()}`, () => {
        if (!pet) return ui.col({ w: "full", pad: 16 }, [ui.text(notice || "Waking up…", { color: "text-weak" })])
        return ui.col({ w: "full", pad: 16, gap: 10, align: "center" }, [
          ui.text(`${pet.name} · Lv ${pet.level} ${pet.stage}`, { weight: "semibold" }),
          portrait(pet, 260),
          ui.text(pet.caption, { color: pet.pose === "error" ? "status-danger" : "text-weak" }),
          ui.text(pet.speed, { size: 16, weight: "semibold" }),
          bar("Fullness", pet.fullness, "success"),
          bar("Energy", pet.energy, "accent"),
          bar("Happiness", pet.happiness, "warning"),
          ui.text(`Food ${pet.food} · XP ${pet.xp}/${pet.xpNext}`, { size: 12, color: "text-weak" }),
          ui.row({ gap: 8 }, [button(view, "Feed", "feed"), button(view, "Play", "play"), button(view, "Nap", "nap")]),
          ui.segmented({
            value: pet.species,
            items: ["chameleon", "octopus", "fox", "cat"].map((id) => ({ id, value: id, label: id })),
            onChange: view.Handler((event: { value?: string }) => void act("species", { species: event.value })),
          }),
          ui.text(notice, { size: 12, color: "text-weak" }),
        ])
      })
    },
  })

  ctx.AddSlot({
    id: "mini",
    at: "sidebar.footer",
    render: (view) => {
      lastRender = Date.now()
      return view.Memo("mini", `${changed.Version()}`, () =>
        pet ? ui.col({ align: "center", pad: 8, gap: 4 }, [portrait(pet, 120), ui.text(pet.caption, { size: 12, color: pet.pose === "error" ? "status-danger" : "text-weak" }), ui.text(pet.speed, { size: 12, weight: "semibold" })]) : null,
      )
    },
  })

  ctx.AddCommand({
    id: "open",
    title: "Pet: show panel",
    slash: { name: "pet" },
    run: () => Layout.TogglePanel("main"),
  })
})
