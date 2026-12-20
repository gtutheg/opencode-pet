// Desktop half: draws the pet and talks to the server part over RPC.
import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { operations } from "./art/canvas.ts"
import { draw } from "./art/characters.ts"
import { follow, ladder, parachute, plan, type Spot, type Trip } from "./art/flight.ts"
import { activityAt } from "./art/idle.ts"
import type { Snapshot } from "./snapshot.ts"

const RPC = "opencode-pet"
const LOOP = 1800
const FRAME = 40
/** The floating pet: its size and its distance from the corner. */
const PET = 120
const HOME_LEFT = 42
const HOME_BOTTOM = 110
const POLL = 1000

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Layout = ctx.GetService("Layout")
  const Sessions = ctx.GetService("Sessions")
  const changed = ctx.CreateSignal()
  let pet: Snapshot | undefined
  let notice = ""
  let lastRender = 0
  let lastPoll = 0
  let ticks = 0
  /** Where the floating pet is while it is away from home. */
  let away: Spot | undefined
  let grip: Spot | undefined
  let trip: Trip | undefined
  /** Position as last drawn; pointer coordinates are relative to it. */
  let drawn: Spot = { x: 0, y: 0 }
  let home: Spot = { x: 0, y: 0 }
  let middle: Spot = { x: 0, y: 0 }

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

  async function choose(species: string | undefined) {
    const result = await call("species", { species })
    if (result?.message) notice = result.message
    await refresh()
  }

  // Animate only while something is on screen; otherwise just keep the data fresh.
  setInterval(() => {
    const now = Date.now()
    if (now - lastPoll >= POLL) void refresh()
    // Full speed only while it is being carried or is on its way back.
    ticks++
    if ((grip || trip || ticks % 2 === 0) && now - lastRender < POLL * 2) changed.Fire()
  }, FRAME)
  void refresh()

  const speedOf = (current: Snapshot, session: string | undefined) => (session && current.speeds[session]) || "– t/s"

  const paint = (shapes: Parameters<typeof operations>[0]) => operations(shapes, (hex) => ui.hex(hex))
  const doing = (current: Snapshot) => (current.pose === "idle" ? activityAt(Date.now()) : undefined)
  /** Only trouble is put into words; everything else the picture already shows. */
  const trouble = (current: Snapshot, size: number) =>
    current.pose === "error" ? [ui.text(current.caption, { size, color: "status-danger" })] : []
  const picture = (current: Snapshot) =>
    paint(draw(current.species, current.pose, (Date.now() % LOOP) / LOOP, doing(current)))

  const portrait = (current: Snapshot, size: number) =>
    ui.canvas({
      w: size,
      h: size,
      viewBox: [100, 100],
      label: `${current.name}, ${current.caption}`,
      shapes: picture(current),
    })

  // Picking the pet up: press on it, move, let go.
  function grab(event: { x?: number; y?: number }) {
    grip = { x: event.x ?? PET / 2, y: event.y ?? PET / 2 }
    away = { ...drawn }
    trip = undefined
    changed.Fire()
  }

  function carry(event: { x?: number; y?: number }, limit: Spot) {
    if (!grip) return
    const clamp = (value: number, max: number) => Math.min(Math.max(0, value), Math.max(0, max))
    away = {
      x: clamp(drawn.x + (event.x ?? grip.x) - grip.x, limit.x),
      y: clamp(drawn.y + (event.y ?? grip.y) - grip.y, limit.y),
    }
    changed.Fire()
  }

  function release() {
    if (!grip || !away) return
    grip = undefined
    trip = plan(away, home, middle, Date.now())
    changed.Fire()
  }

  /** The pet floating over the window, with whatever is bringing it home. */
  function floating(view: any, current: Snapshot, width: number, height: number) {
    home = { x: HOME_LEFT, y: Math.max(0, height - HOME_BOTTOM - PET) }
    middle = { x: (width - PET) / 2, y: (height - PET) / 2 }
    const step = trip ? follow(trip, Date.now()) : undefined
    if (step?.done) {
      trip = undefined
      away = undefined
    } else if (step) away = { x: step.x, y: step.y }
    const spot = away ?? home
    drawn = spot
    const extras = []
    if (trip && step?.way === "ladder" && step.ladder > 0) {
      // The ladder runs between the pet's feet at both ends, in a canvas just around it.
      const feet = (at: Spot) => ({ x: at.x + PET / 2, y: at.y + PET })
      const [foot, top] = [feet(trip.from), feet(trip.middle)]
      const corner = { x: Math.min(foot.x, top.x) - 24, y: Math.min(foot.y, top.y) - 24 }
      const [w, h] = [Math.abs(top.x - foot.x) + 48, Math.abs(top.y - foot.y) + 48]
      const local = (at: Spot) => ({ x: at.x - corner.x, y: at.y - corner.y })
      extras.push(
        ui.canvas({
          key: "ladder",
          pin: { left: corner.x, top: corner.y },
          w,
          h,
          viewBox: [w, h],
          shapes: paint(ladder(local(foot), local(top), step.ladder)),
        }),
      )
    }
    if (step?.way === "parachute") {
      extras.push(
        ui.canvas({ key: "chute", pin: { left: spot.x + 5, top: spot.y - 90 }, w: 110, h: 110, viewBox: [100, 100], shapes: paint(parachute()) }),
      )
    }
    return ui.box({ w: width, h: height }, [
      ...extras,
      ui.canvas({
        key: "pet",
        pin: { left: spot.x, top: spot.y },
        w: PET,
        h: PET,
        viewBox: [100, 100],
        cursor: grip ? "grabbing" : "grab",
        label: `${current.name}, ${current.caption}`,
        shapes: picture(current),
        onPointerDown: view.Handler(grab),
        onPointerMove: view.Handler((event: { x?: number; y?: number }) => carry(event, { x: width - PET, y: height - PET })),
        onPointerUp: view.Handler(release),
      }),
    ])
  }

  ctx.AddPanel({
    id: "main",
    title: "Pet",
    description: "Your coding companion",
    render: (view, props) => {
      lastRender = Date.now()
      return view.Memo("pet", `${props.sessionId}:${changed.Version()}`, () => {
        if (!pet) return ui.col({ w: "full", pad: 16 }, [ui.text(notice || "Waking up…", { color: "text-weak" })])
        return ui.col({ w: "full", pad: 16, gap: 10, align: "center" }, [
          ui.text(pet.name, { weight: "semibold" }),
          portrait(pet, 260),
          ...trouble(pet, 14),
          ui.text(speedOf(pet, props.sessionId), { size: 16, weight: "semibold" }),
          ui.segmented({
            value: pet.species,
            items: ["chameleon", "octopus", "fox", "cat", "dragon", "hex", "anime", "anna"].map((id) => ({ id, value: id, label: id })),
            onChange: view.Handler((event: { value?: string }) => void choose(event.value)),
          }),
          ui.text(notice, { size: 12, color: "text-weak" }),
        ])
      })
    },
  })

  // Keeps room in the sidebar for the pet, which is drawn on the overlay above it,
  // and shows the speed under it.
  ctx.AddSlot({
    id: "room",
    at: "sidebar.footer",
    render: (view) => {
      lastRender = Date.now()
      const session = Sessions.Routed()?.id
      return view.Memo("room", `${session}:${changed.Version()}`, () =>
        pet
          ? ui.col({ align: "center", pad: 8, gap: 4 }, [
              ui.box({ h: PET }, []),
              ...trouble(pet, 12),
              ui.text(speedOf(pet, session), { size: 12, weight: "semibold" }),
            ])
          : null,
      )
    },
  })

  ctx.AddSlot({
    id: "pet",
    at: "window.overlay",
    render: (view, props) => {
      lastRender = Date.now()
      const [width, height] = [props.width ?? 0, props.height ?? 0]
      return view.Memo("floating", `${Sessions.Routed()?.id}:${width}x${height}:${changed.Version()}`, () =>
        pet && width && height ? floating(view, pet, width, height) : null,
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
