// Desktop half: draws the pet and talks to the server part over RPC.
import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { operations } from "./art/canvas.ts"
import { draw } from "./art/characters.ts"
import { follow, ladder, parachute, plan, type Spot, type Trip } from "./art/flight.ts"
import { activityAt } from "./art/idle.ts"
import { CUSTOM_SPECIES, CUSTOM_SHEETS } from "./art/sheets/index.ts"
import type { Snapshot } from "./snapshot.ts"

const RPC = "opencode-pet"
const LOOP = 1800
const FRAME = 40
/** The floating pet: its size and its distance from the corner. */
const PET = 120
const HOME_LEFT = 42
const HOME_BOTTOM = 110
/** The draggable box holding the speed and the song. */
const LABEL = { w: 180, h: 56 }
/** Every character in the picker: the drawn ones, then imported sheets by name. */
const PICKER = [
  ...["chameleon", "octopus", "fox", "cat", "dragon", "hex", "anime", "anna"].map((id) => ({ id, value: id, label: id })),
  ...CUSTOM_SPECIES.map((id) => ({ id, value: id, label: CUSTOM_SHEETS[id]?.name ?? id })),
]

interface Hold {
  target: "pet" | "speed"
  x: number
  y: number
  /** Alt was held: this moves it for good. */
  moving: boolean
}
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
  let grip: Hold | undefined
  let labelAway: Spot | undefined
  let labelDrawn: Spot = { x: 0, y: 0 }
  let trip: Trip | undefined
  /** Position as last drawn; pointer coordinates are relative to it. */
  let drawn: Spot = { x: 0, y: 0 }
  let home: Spot = { x: 0, y: 0 }
  let middle: Spot = { x: 0, y: 0 }

  async function call(method: string, input: object = {}) {
    const response = await Server.RpcAsync(RPC, method, input)
    if (!response.ok) {
      notice = response.error ?? "The pet server is not reachable."
      changed.Fire()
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
  const doing = (current: Snapshot) =>
    current.pose !== "idle" ? undefined : current.song ? "music" : activityAt(Date.now())
  /** Only trouble is put into words; everything else the picture already shows. */
  const trouble = (current: Snapshot, size: number) =>
    current.pose === "error" ? [ui.text(current.caption, { size, color: "status-danger" })] : []
  const picture = (current: Snapshot, activity = doing(current), held = false) =>
    paint(draw(current.species, current.pose, (Date.now() % (held ? LOOP / 3 : LOOP)) / (held ? LOOP / 3 : LOOP), activity, held))

  const portrait = (current: Snapshot, size: number) =>
    ui.canvas({
      w: size,
      h: size,
      viewBox: [100, 100],
      label: `${current.name}, ${current.caption}`,
      shapes: picture(current),
    })

  type Pointer = { x?: number; y?: number; alt?: boolean }

  // Picking something up: press on it, move, let go.
  function grab(target: Hold["target"], event: Pointer) {
    // The speed label only moves with Alt.
    if (target === "speed" && !event.alt) return
    grip = { target, x: event.x ?? 0, y: event.y ?? 0, moving: Boolean(event.alt) }
    if (target === "pet") {
      away = { ...drawn }
      trip = undefined
    } else labelAway = { ...labelDrawn }
    changed.Fire()
  }

  function carry(target: Hold["target"], event: Pointer, limit: Spot) {
    if (grip?.target !== target) return
    const clamp = (value: number, max: number) => Math.min(Math.max(0, value), Math.max(0, max))
    const from = target === "pet" ? drawn : labelDrawn
    const next = {
      x: clamp(from.x + (event.x ?? grip.x) - grip.x, limit.x),
      y: clamp(from.y + (event.y ?? grip.y) - grip.y, limit.y),
    }
    if (target === "pet") away = next
    else labelAway = next
    changed.Fire()
  }

  function release(target: Hold["target"], window: { width: number; height: number }) {
    if (grip?.target !== target) return
    const { moving } = grip
    grip = undefined
    const spot = target === "pet" ? away : labelAway
    if (spot && moving && pet) {
      // The new place, kept by the server so it survives a restart.
      const size = target === "pet" ? PET : LABEL.h
      const place = { x: spot.x, bottom: Math.max(0, window.height - spot.y - size) }
      pet = { ...pet, [target === "pet" ? "place" : "speedPlace"]: place }
      if (target === "pet") away = undefined
      else labelAway = undefined
      void call("place", { target, ...place })
    } else if (spot && target === "pet") trip = plan(spot, home, middle, Date.now())
    changed.Fire()
  }

  /** Turns a saved place into a position that is still inside the window. */
  const at = (place: { x: number; bottom: number }, width: number, height: number, w: number, h: number): Spot => ({
    x: Math.min(place.x, Math.max(0, width - w)),
    y: Math.min(Math.max(0, height - place.bottom - h), Math.max(0, height - h)),
  })

  /** The pet floating over the window, with its speed label and whatever brings it home. */
  function floating(view: any, current: Snapshot, width: number, height: number) {
    // It is out in its own window.
    if (current.overlay) return null
    const usual = { x: HOME_LEFT, y: Math.max(0, height - HOME_BOTTOM - PET) }
    home = current.place ? at(current.place, width, height, PET, PET) : usual
    // Above home, so the last leg is always downwards.
    middle = { x: (width - PET) / 2, y: Math.max(0, Math.min((height - PET) / 2, home.y - 60)) }
    const step = trip ? follow(trip, Date.now()) : undefined
    if (step?.done) {
      trip = undefined
      away = undefined
    } else if (step) away = { x: step.x, y: step.y }
    const spot = away ?? home
    drawn = spot

    const session = Sessions.Routed()?.id
    // Unmoved, the label sits under the pet's home.
    const resting = current.speedPlace
      ? at(current.speedPlace, width, height, LABEL.w, LABEL.h)
      : at({ x: Math.max(0, home.x - (LABEL.w - PET) / 2), bottom: height - home.y - PET - LABEL.h }, width, height, LABEL.w, LABEL.h)
    const label = labelAway ?? resting
    labelDrawn = label

    const window = { width, height }
    const handlers = (target: Hold["target"], limit: Spot) => ({
      onPointerDown: view.Handler((event: Pointer) => grab(target, event)),
      onPointerMove: view.Handler((event: Pointer) => carry(target, event, limit)),
      onPointerUp: view.Handler(() => release(target, window)),
    })

    const extras = []
    if (trip && step?.way === "ladder" && step.ladder > 0) {
      // The ladder runs between the pet's feet at both ends, in a canvas just around it.
      const feet = (spot: Spot) => ({ x: spot.x + PET / 2, y: spot.y + PET })
      const [foot, top] = [feet(trip.from), feet(trip.middle)]
      const corner = { x: Math.min(foot.x, top.x) - 24, y: Math.min(foot.y, top.y) - 24 }
      const [w, h] = [Math.abs(top.x - foot.x) + 48, Math.abs(top.y - foot.y) + 48]
      const local = (spot: Spot) => ({ x: spot.x - corner.x, y: spot.y - corner.y })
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
    const song = current.hideSong ? undefined : current.song
    const lines = [
      ...(song ? [ui.text(`♪ ${song.artist ? `${song.artist} – ` : ""}${song.title}`, { size: 11, color: "text-weak" })] : []),
      ...trouble(current, 11),
      ...(current.hideSpeed ? [] : [ui.text(speedOf(current, session), { size: 12, weight: "semibold" })]),
    ]
    return ui.box({ w: width, h: height }, [
      ...extras,
      ui.canvas({
        key: "pet",
        pin: { left: spot.x, top: spot.y },
        w: PET,
        h: PET,
        viewBox: [100, 100],
        cursor: grip?.target === "pet" ? "grabbing" : "grab",
        label: `${current.name}, ${current.caption}`,
        help: "Drag to play. Alt + drag to move for good.",
        // Carried it struggles; on the way home it just travels.
        shapes: picture(current, grip?.target === "pet" || trip ? undefined : doing(current), grip?.target === "pet"),
        ...handlers("pet", { x: width - PET, y: height - PET }),
      }),
      // Nothing to say, nothing to drag.
      ...(lines.length
        ? [
            ui.canvas(
              {
                key: "speed",
                pin: { left: label.x, top: label.y },
                w: LABEL.w,
                h: LABEL.h,
                cursor: "move",
                help: "Alt + drag to move.",
                shapes: [],
                ...handlers("speed", { x: width - LABEL.w, y: height - LABEL.h }),
              },
              [ui.col({ w: LABEL.w, align: "center", gap: 2 }, lines)],
            ),
          ]
        : []),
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
            items: PICKER,
            onChange: view.Handler((event: { value?: string }) => void choose(event.value)),
          }),
          ui.text(notice, { size: 12, color: "text-weak" }),
        ])
      })
    },
  })

  // Keeps the sidebar clear where the pet and its speed rest, unless they were moved.
  ctx.AddSlot({
    id: "room",
    at: "sidebar.footer",
    render: (view) =>
      view.Memo("room", `${changed.Version()}`, () =>
        pet
          ? pet.place || pet.overlay ? null : ui.box({ h: PET + LABEL.h }, [])
          : notice ? ui.text(`Pet: ${notice}`, { size: 11, color: "text-weak" }) : null,
      ),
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

  ctx.AddCommand({
    id: "overlay",
    title: "Pet: in its own window or inside the app",
    slash: { name: "pet-overlay" },
    run: () => void call("toggle", { what: "overlay" }),
  })

  for (const [what, name] of [["song", "pet-song"], ["speed", "pet-speed"]] as const) {
    ctx.AddCommand({
      id: what,
      title: `Pet: show or hide the ${what === "song" ? "song title" : "speed"}`,
      slash: { name },
      run: () => void call("toggle", { what }),
    })
  }
})
