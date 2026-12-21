// What the separate always-on-top window shows: the same pet, drag and way home
// as inside the app, in screen coordinates. Pure; `overlay.ts` owns the process.
import type { Snapshot } from "../gui/snapshot.ts"
import { operations } from "../gui/art/canvas.ts"
import { draw } from "../gui/art/characters.ts"
import { follow, ladder, parachute, plan, type Spot, type Trip } from "../gui/art/flight.ts"
import { activityAt } from "../gui/art/idle.ts"
import type { Shape } from "../gui/art/shapes.ts"
import type { Place } from "./core/pet.ts"

export const PET = 120
export const LABEL = { w: 220, h: 58 }
/** The little hover toolbar under the pet: Pin and Only here. */
export const TOOL = { w: 174, h: 30 }
const LOOP = 2400

export interface Rect extends Spot {
  w: number
  h: number
}

export interface Screen {
  /** All monitors together. */
  all: Rect
  /** The primary monitor without the taskbar. */
  work: Rect
}

export type Target = "pet" | "speed"

export type Pointer =
  | { type: "down"; target: Target; x: number; y: number; alt: boolean }
  | { type: "move"; x: number; y: number }
  | { type: "up" }

export type Panel = Rect & { xaml: string }

export interface Frame {
  pet: Panel
  label: Panel | null
  /** The hover toolbar, or null while the pointer is away. */
  tools: Rect | null
}

export interface View extends Snapshot {
  /** Speed of the session that was active last. */
  speed: string
  windowPlace?: Place
  windowSpeedPlace?: Place
}

const number = (n: number) => Math.round(n * 100) / 100
const escape = (text: string) => text.replace(/[&<>'"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Shapes drawn on a `size`-wide design canvas, as XAML placed at `left`,`top`. */
function xamlShapes(shapes: readonly Shape[], left: number, top: number, scale: number) {
  const point = ([x, y]: number[]) => `${number(left + x! * scale)},${number(top + y! * scale)}`
  return operations(shapes)
    .map((op) => {
      if (op.kind === "line") {
        const [from, to] = [point(op.from).split(","), point(op.to).split(",")]
        return `<Line X1='${from[0]}' Y1='${from[1]}' X2='${to[0]}' Y2='${to[1]}' Stroke='${op.color}' StrokeThickness='${number(op.width * scale)}' StrokeStartLineCap='Round' StrokeEndLineCap='Round'/>`
      }
      const stroke = op.stroke
        ? ` Stroke='${op.stroke}' StrokeThickness='${number(op.strokeWidth! * scale)}' StrokeLineJoin='Round'`
        : ""
      return `<Polygon Points='${op.points.map(point).join(" ")}' Fill='${op.fill}'${stroke}/>`
    })
    .join("")
}

const canvas = (body: string) =>
  `<Canvas xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'>${body}</Canvas>`

/** Nearly invisible, but solid enough to be grabbed. */
const handle = (x: number, y: number, w: number, h: number) =>
  `<Rectangle Canvas.Left='${number(x)}' Canvas.Top='${number(y)}' Width='${w}' Height='${h}' Fill='#01000000'/>`

/** `{}` keeps a song title starting with a brace from being read as markup. */
const textLine = (text: string, size: number, color: string) =>
  `<TextBlock Text='{}${escape(text)}' FontSize='${size}' Foreground='${color}' TextAlignment='Center' TextTrimming='CharacterEllipsis' MaxWidth='${LABEL.w - 16}'/>`

export function createStage(save: (target: Target, place: Place) => void) {
  let grip: { target: Target; x: number; y: number; moving: boolean } | undefined
  let away: Spot | undefined
  let labelAway: Spot | undefined
  let trip: Trip | undefined
  let drawn: Spot = { x: 0, y: 0 }
  let labelDrawn: Spot = { x: 0, y: 0 }
  let home: Spot = { x: 0, y: 0 }
  let screen: Screen | undefined
  /** Places just saved, until the pet file reports them back. */
  const saved: Partial<Record<Target, Place>> = {}

  const clamp = (spot: Spot, w: number, h: number): Spot => {
    const all = screen!.all
    return {
      x: Math.min(Math.max(all.x, spot.x), all.x + all.w - w),
      y: Math.min(Math.max(all.y, spot.y), all.y + all.h - h),
    }
  }
  /** Places are kept from the left and bottom edges of all monitors together. */
  const fromPlace = (place: Place, w: number, h: number) =>
    clamp({ x: screen!.all.x + place.x, y: screen!.all.y + screen!.all.h - place.bottom - h }, w, h)
  const toPlace = (spot: Spot, h: number): Place => ({
    x: Math.round(spot.x - screen!.all.x),
    bottom: Math.max(0, Math.round(screen!.all.y + screen!.all.h - spot.y - h)),
  })
  const middle = (): Spot => {
    const work = screen!.work
    return { x: work.x + (work.w - PET) / 2, y: Math.min(work.y + (work.h - PET) / 2, home.y - 60) }
  }

  function pointer(event: Pointer, now: number) {
    if (!screen) return
    if (event.type === "down") {
      // The speed label only moves with Alt.
      if (event.target === "speed" && !event.alt) return
      grip = { target: event.target, x: event.x, y: event.y, moving: event.alt }
      if (event.target === "pet") {
        away = { ...drawn }
        trip = undefined
      } else labelAway = { ...labelDrawn }
      return
    }
    if (!grip) return
    if (event.type === "move") {
      const from = grip.target === "pet" ? away! : labelAway!
      const size = grip.target === "pet" ? { w: PET, h: PET } : LABEL
      const next = clamp({ x: from.x + event.x - grip.x, y: from.y + event.y - grip.y }, size.w, size.h)
      grip = { ...grip, x: event.x, y: event.y }
      if (grip.target === "pet") away = next
      else labelAway = next
      return
    }
    const { target, moving } = grip
    grip = undefined
    const spot = target === "pet" ? away! : labelAway!
    if (moving) {
      const place = toPlace(spot, target === "pet" ? PET : LABEL.h)
      saved[target] = place
      save(target, place)
      if (target === "pet") away = undefined
      else labelAway = undefined
    } else if (target === "pet") trip = plan(spot, home, middle(), now)
  }

  function frame(view: View, now: number, hovered = false): Frame | undefined {
    if (!screen) return
    const place = (target: Target, stored: Place | undefined) => {
      const fresh = saved[target]
      if (fresh && stored && fresh.x === stored.x && fresh.bottom === stored.bottom) delete saved[target]
      return saved[target] ?? stored
    }
    const petPlace = place("pet", view.windowPlace)
    const work = screen.work
    home = petPlace
      ? fromPlace(petPlace, PET, PET)
      : { x: work.x + 40, y: work.y + work.h - PET - LABEL.h - 10 }
    const step = trip ? follow(trip, now) : undefined
    if (step?.done) {
      trip = undefined
      away = undefined
    } else if (step) away = { x: step.x, y: step.y }
    const spot = away ?? home
    drawn = spot

    // The window is just big enough for the pet and whatever carries it.
    let [left, top, right, bottom] = [spot.x, spot.y, spot.x + PET, spot.y + PET]
    const grow = (x1: number, y1: number, x2: number, y2: number) => {
      ;[left, top, right, bottom] = [Math.min(left, x1), Math.min(top, y1), Math.max(right, x2), Math.max(bottom, y2)]
    }
    const feet = (at: Spot) => ({ x: at.x + PET / 2, y: at.y + PET })
    const climbing = trip && step?.way === "ladder" && step.ladder > 0 ? [feet(trip.from), feet(trip.middle)] : undefined
    if (climbing) {
      const [a, b] = climbing as [Spot, Spot]
      grow(Math.min(a.x, b.x) - 24, Math.min(a.y, b.y) - 24, Math.max(a.x, b.x) + 24, Math.max(a.y, b.y) + 24)
    }
    const chute = step?.way === "parachute"
    if (chute) grow(spot.x + 5, spot.y - 90, spot.x + 115, spot.y + 20)

    const local = (at: Spot) => ({ x: at.x - left, y: at.y - top })
    const at = local(spot)
    const held = grip?.target === "pet"
    const activity =
      held || trip || view.pose !== "idle" ? undefined : view.song ? ("music" as const) : activityAt(now)
    const length = held ? LOOP / 3 : LOOP
    const shapes = draw(view.species, view.pose, (now % length) / length, activity, held)
    const body =
      (climbing ? xamlShapes(ladder(local(climbing[0]!), local(climbing[1]!), step!.ladder), 0, 0, 1) : "") +
      (chute ? xamlShapes(parachute(), at.x + 5, at.y - 90, 1.1) : "") +
      handle(at.x + 15, at.y + 10, PET - 30, PET - 10) +
      xamlShapes(shapes, at.x, at.y, PET / 100)
    const pet = { x: left, y: top, w: right - left, h: bottom - top, xaml: canvas(body) }

    const lines = [
      ...(view.song && !view.hideSong
        ? [textLine(`♪ ${view.song.artist ? `${view.song.artist} – ` : ""}${view.song.title}`, 11, "#c9d4e5")]
        : []),
      ...(view.pose === "error" ? [textLine(view.caption, 11, "#ff7b85")] : []),
      ...(view.hideSpeed ? [] : [textLine(view.speed, 13, "#ffffff")]),
    ]
    const speedPlace = place("speed", view.windowSpeedPlace)
    const rest = speedPlace
      ? fromPlace(speedPlace, LABEL.w, LABEL.h)
      : clamp({ x: home.x - (LABEL.w - PET) / 2, y: home.y + PET }, LABEL.w, LABEL.h)
    const where = labelAway ?? rest
    labelDrawn = where
    const label = lines.length
      ? {
          ...where,
          ...LABEL,
          xaml: canvas(
            handle(0, 0, LABEL.w, LABEL.h) +
              `<Grid Width='${LABEL.w}'><Border Background='#b0141c2c' CornerRadius='8' Padding='8,2' HorizontalAlignment='Center' VerticalAlignment='Top'><StackPanel>${lines.join("")}</StackPanel></Border></Grid>`,
          ),
        }
      : null
    // The hover toolbar sits right under the pet, in the place of the pill.
    let tools: Rect | null = null
    if (hovered) {
      const bounds = screen.work
      const x = Math.min(Math.max(spot.x + PET / 2 - TOOL.w / 2, bounds.x + 4), bounds.x + bounds.w - TOOL.w - 4)
      let y = spot.y + PET + 4
      if (y + TOOL.h > bounds.y + bounds.h - 4) y = spot.y - TOOL.h - 6
      y = Math.min(Math.max(y, bounds.y + 4), bounds.y + bounds.h - TOOL.h - 4)
      tools = { x: Math.round(x), y: Math.round(y), ...TOOL }
    }
    return { pet, label, tools }
  }

  return {
    pointer,
    frame,
    travelling: () => trip !== undefined,
    resize(next: Screen) {
      screen = next
    },
  }
}
