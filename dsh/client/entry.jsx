// Browser half of the DSH adapter. Bundled by dsh/build.mjs into dsh/client.js
// and loaded by the Harness module loader. React is supplied by the host.
import { draw } from "../../gui/art/characters.ts"
import { operations } from "../../gui/art/canvas.ts"
import { activityAt } from "../../gui/art/idle.ts"
import { CUSTOM_SHEETS } from "../../gui/art/sheets/index.ts"
import { SPECIES } from "../../src/core/pet.ts"

const SIZE = 132
const POLL = 250
const FRAME = 38
const LOOP = 1800
const ENDPOINT = "/opencode-pet/state"
const STORAGE = "opencode-pet:dsh-position"

const BUILTIN_NAMES = {
  chameleon: "Chameleon",
  octopus: "Octopus",
  fox: "Fox",
  cat: "Cat",
  dragon: "Dragon",
  hex: "Hex",
  anime: "Anime",
  anna: "Anna",
}

const nameOf = (id) => BUILTIN_NAMES[id] ?? CUSTOM_SHEETS[id]?.name ?? id
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high))

const CSS = `
.dsh-opencode-pet {
  font-family: inherit;
  color: var(--dsw-alias-label-primary);
  -webkit-user-select: none;
  user-select: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.dsh-opencode-pet__stage {
  appearance: none;
  border: 0;
  margin: 0;
  padding: 0;
  background: transparent;
  line-height: 0;
  border-radius: 20px;
  cursor: grab;
  pointer-events: auto;
  touch-action: none;
  outline: none;
}
.dsh-opencode-pet__stage:active { cursor: grabbing; }
.dsh-opencode-pet__stage:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-opencode-pet__canvas {
  display: block;
  width: ${SIZE}px;
  height: ${SIZE}px;
  pointer-events: none;
}
.dsh-opencode-pet__label {
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 17px;
  pointer-events: none;
}
.dsh-opencode-pet__edit {
  position: absolute;
  top: 2px;
  right: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  opacity: 0.86;
  pointer-events: none;
  transition: opacity 120ms ease;
}
.dsh-opencode-pet:hover .dsh-opencode-pet__edit,
.dsh-opencode-pet:focus-within .dsh-opencode-pet__edit { opacity: 1; color: var(--dsw-alias-label-primary); }
.dsh-opencode-pet__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.dsh-opencode-pet__label[data-tone="error"] {
  color: var(--dsw-alias-state-error-primary);
  border-color: var(--dsw-alias-state-error-primary);
}
.dsh-opencode-pet__label[data-tone="success"] { color: var(--dsw-alias-state-success-primary); }
.dsh-opencode-pet__panel {
  position: absolute;
  pointer-events: auto;
  width: 292px;
  box-sizing: border-box;
  padding: 12px;
  border-radius: 16px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-overlay);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 10px 28px color-mix(in srgb, var(--dsw-alias-label-primary) 16%, transparent);
  -webkit-user-select: text;
  user-select: text;
  cursor: default;
  right: 0;
  bottom: calc(100% + 8px);
}
.dsh-opencode-pet__panel[data-align="left"] { right: auto; left: 0; }
.dsh-opencode-pet__panel[data-below="true"] { bottom: auto; top: calc(100% + 8px); }
.dsh-opencode-pet__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.dsh-opencode-pet__title { font-size: 13px; font-weight: 600; line-height: 20px; }
.dsh-opencode-pet__close {
  appearance: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 17px;
  line-height: 24px;
  cursor: pointer;
}
.dsh-opencode-pet__close:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-opencode-pet__section {
  margin: 0 0 6px;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
.dsh-opencode-pet__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.dsh-opencode-pet__choice {
  appearance: none;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 32px;
  padding: 4px 5px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  line-height: 14px;
  text-align: center;
  cursor: pointer;
}
.dsh-opencode-pet__choice:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.dsh-opencode-pet__choice[aria-pressed="true"] {
  background: var(--dsw-alias-brand-primary);
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
  font-weight: 600;
}
.dsh-opencode-pet__form {
  margin-top: 11px;
  padding-top: 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsh-opencode-pet__form label { display: block; margin-bottom: 5px; }
.dsh-opencode-pet__row { display: flex; gap: 6px; }
.dsh-opencode-pet__input {
  flex: 1;
  min-width: 0;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  outline: none;
}
.dsh-opencode-pet__input:focus { border-color: var(--dsw-alias-brand-primary); }
.dsh-opencode-pet__save {
  appearance: none;
  padding: 6px 12px;
  border: 0;
  border-radius: 8px;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  cursor: pointer;
}
.dsh-opencode-pet__motion {
  appearance: none;
  margin-top: 10px;
  padding: 4px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 15px;
  cursor: pointer;
}
.dsh-opencode-pet__motion:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsh-opencode-pet__choice:focus-visible,
.dsh-opencode-pet__close:focus-visible,
.dsh-opencode-pet__save:focus-visible,
.dsh-opencode-pet__motion:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-opencode-pet button:disabled { opacity: 0.55; cursor: default; }
.dsh-opencode-pet__notice {
  margin-top: 8px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 11px;
  line-height: 15px;
}
`

function storedPosition() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE) ?? "null")
    if (saved && Number.isFinite(saved.right) && Number.isFinite(saved.bottom)) {
      return {
        right: clamp(saved.right, 0, Math.max(0, window.innerWidth - SIZE)),
        bottom: clamp(saved.bottom, 0, Math.max(0, window.innerHeight - (SIZE + 22))),
      }
    }
  } catch {}
  return { right: 24, bottom: 140 }
}

async function call(payload) {
  const init = payload
    ? {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(payload),
      }
    : { credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } }
  const response = await fetch(ENDPOINT, init)
  let data
  try {
    data = await response.json()
  } catch {}
  if (!response.ok) throw new Error(data?.error ?? `Pet server answered ${response.status}.`)
  return data
}

function paint(canvas, snapshot, now, held) {
  const period = held ? LOOP / 3 : LOOP
  const t = (now % period) / period
  const activity = snapshot.pose === "idle" && !held ? activityAt(now) : undefined
  let ops
  try {
    ops = operations(draw(snapshot.species, snapshot.pose, t, activity, held))
  } catch {
    return
  }
  const context = canvas.getContext("2d")
  if (!context) return
  const scale = canvas.width / 100
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.setTransform(scale, 0, 0, scale, 0, 0)
  context.lineJoin = "round"
  context.lineCap = "round"
  for (const op of ops) {
    if (op.kind === "line") {
      context.beginPath()
      context.moveTo(op.from[0], op.from[1])
      context.lineTo(op.to[0], op.to[1])
      context.strokeStyle = op.color
      context.lineWidth = op.width
      context.stroke()
      continue
    }
    context.beginPath()
    context.moveTo(op.points[0][0], op.points[0][1])
    for (let i = 1; i < op.points.length; i++) context.lineTo(op.points[i][0], op.points[i][1])
    context.closePath()
    context.fillStyle = op.fill
    context.fill()
    if (op.stroke) {
      context.strokeStyle = op.stroke
      context.lineWidth = op.strokeWidth
      context.stroke()
    }
  }
}

export function createPlugin(React) {
  const { useEffect, useRef, useState } = React

  function PetOverlay() {
    const [snapshot, setSnapshot] = useState(null)
    const [offline, setOffline] = useState(false)
    const [notice, setNotice] = useState("")
    const [busy, setBusy] = useState(false)
    const [open, setOpen] = useState(false)
    const [paused, setPaused] = useState(false)
    const [announcement, setAnnouncement] = useState("")
    const [nameDraft, setNameDraft] = useState("")
    const [position, setPosition] = useState(storedPosition)
    const [dragged, setDragged] = useState(null)
    const [held, setHeld] = useState(false)
    const rootRef = useRef(null)
    const canvasRef = useRef(null)
    const stageRef = useRef(null)
    const snapshotRef = useRef(null)
    const heldRef = useRef(false)
    const pausedRef = useRef(false)
    const reducedRef = useRef(false)
    const staticSnapRef = useRef(null)
    const staticHeldRef = useRef(false)
    const poseKeyRef = useRef("")
    const dragRef = useRef(null)
    snapshotRef.current = snapshot
    heldRef.current = held
    pausedRef.current = paused

    // Poll the Host half for the pose, name, character and speed.
    useEffect(() => {
      let alive = true
      const tick = async () => {
        try {
          const next = await call()
          if (!alive) return
          setSnapshot(next)
          setOffline(false)
          // Screen readers hear pose changes only, never the changing speed.
          const key = next.pose === "error" ? `error:${next.caption}` : next.pose
          if (key !== poseKeyRef.current) {
            poseKeyRef.current = key
            const words = next.pose === "error" ? next.caption : next.pose === "work" ? "bug hunting…" : next.pose === "think" ? "thinking…" : next.pose === "success" ? "SUCCESS!" : "watching"
            setAnnouncement(`${next.name}: ${words}`)
          }
        } catch {
          if (alive) setOffline(true)
        }
      }
      void tick()
      const timer = setInterval(() => void tick(), POLL)
      return () => {
        alive = false
        clearInterval(timer)
      }
    }, [])

    // The canvas is always mounted, so one animation loop lasts for the plugin's lifetime.
    useEffect(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1))
      const side = Math.round(SIZE * ratio)
      canvas.width = side
      canvas.height = side
      let raf = 0
      let last = 0
      const motion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null
      const syncMotion = () => {
        reducedRef.current = Boolean(motion?.matches)
        last = 0
      }
      syncMotion()
      motion?.addEventListener?.("change", syncMotion)
      const loop = (now) => {
        raf = requestAnimationFrame(loop)
        const snap = snapshotRef.current
        if (!snap) return
        if (pausedRef.current || reducedRef.current) {
          // Stand still, but still repaint when the pose, pet or held state changes.
          if (staticSnapRef.current !== snap || staticHeldRef.current !== heldRef.current) {
            staticSnapRef.current = snap
            staticHeldRef.current = heldRef.current
            paint(canvas, snap, 0, heldRef.current)
          }
          return
        }
        staticSnapRef.current = null
        if (now - last < FRAME) return
        last = now
        paint(canvas, snap, now, heldRef.current)
      }
      raf = requestAnimationFrame(loop)
      return () => {
        cancelAnimationFrame(raf)
        motion?.removeEventListener?.("change", syncMotion)
      }
    }, [])

    // Keep the whole pet, including its pill and top margin, inside the window.
    useEffect(() => {
      const fit = () => {
        const root = rootRef.current
        const width = root?.offsetWidth || SIZE
        const height = root?.offsetHeight || SIZE + 22
        setPosition((previous) => {
          const right = clamp(previous.right, 0, Math.max(0, window.innerWidth - width))
          const bottom = clamp(previous.bottom, 0, Math.max(0, window.innerHeight - height))
          return right === previous.right && bottom === previous.bottom ? previous : { right, bottom }
        })
      }
      fit()
      window.addEventListener("resize", fit)
      return () => window.removeEventListener("resize", fit)
    }, [])

    useEffect(() => {
      if (!open) return
      const onKey = (event) => {
        if (event.key === "Escape" && !busy) setOpen(false)
      }
      window.addEventListener("keydown", onKey)
      return () => window.removeEventListener("keydown", onKey)
    }, [open, busy])

    const send = async (payload) => {
      setBusy(true)
      setNotice("")
      try {
        const next = await call(payload)
        setSnapshot(next)
        setOffline(false)
        return true
      } catch (error) {
        setNotice(error instanceof Error ? error.message : String(error))
        return false
      } finally {
        setBusy(false)
      }
    }

    const toggle = () => {
      if (busy) return
      setNotice("")
      if (!open) setNameDraft(snapshot?.name ?? "")
      setOpen((value) => !value)
    }

    const onPointerDown = (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return
      const rect = rootRef.current?.getBoundingClientRect()
      if (!rect) return
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startLeft: rect.left,
        startTop: rect.top,
        width: rect.width,
        height: rect.height,
        moved: false,
      }
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {}
    }

    const onPointerMove = (event) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      if (!drag.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 6) return
        drag.moved = true
        setHeld(true)
        setOpen(false)
        setNotice("")
      }
      setDragged({
        left: clamp(drag.startLeft + dx, 0, Math.max(0, window.innerWidth - drag.width)),
        top: clamp(drag.startTop + dy, 0, Math.max(0, window.innerHeight - drag.height)),
      })
    }

    const finishDrag = (event, cancelled) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      dragRef.current = null
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {}
      setHeld(false)
      if (!drag.moved) {
        if (!cancelled) toggle()
        return
      }
      if (!cancelled) {
        const dx = event.clientX - drag.startX
        const dy = event.clientY - drag.startY
        const left = clamp(drag.startLeft + dx, 0, Math.max(0, window.innerWidth - drag.width))
        const top = clamp(drag.startTop + dy, 0, Math.max(0, window.innerHeight - drag.height))
        const next = {
          right: Math.max(0, Math.round(window.innerWidth - drag.width - left)),
          bottom: Math.max(0, Math.round(window.innerHeight - drag.height - top)),
        }
        setPosition(next)
        try {
          window.localStorage.setItem(STORAGE, JSON.stringify(next))
        } catch {}
      }
      setDragged(null)
    }

    const rename = async (event) => {
      event.preventDefault()
      await send({ action: "rename", name: nameDraft })
    }

    const current = snapshot
    const approximateTop = dragged ? dragged.top : window.innerHeight - position.bottom - SIZE
    const approximateLeft = dragged ? dragged.left : window.innerWidth - position.right - SIZE
    const rootStyle = {
      position: "fixed",
      width: SIZE,
      zIndex: 2147483000,
      pointerEvents: "none",
      ...(dragged ? { left: dragged.left, top: dragged.top } : { right: position.right, bottom: position.bottom }),
    }
    const tone = current?.pose === "error" ? "error" : current?.pose === "success" ? "success" : undefined
    const label = !current
      ? offline
        ? "Pet: host not reachable"
        : "Waking up…"
      : offline
        ? "reconnecting…"
          : tone === "error"
          ? current.caption
          : `${current.name} · ${current.speed}`

    // Windows uses the real always-on-top window (src/overlay.ts); this HTML
    // overlay remains the fallback where the native window is unavailable.
    if (current?.native) return null

    return (
      <div ref={rootRef} className="dsh-opencode-pet" style={rootStyle}>
        <style>{CSS}</style>
        <span className="dsh-opencode-pet__edit" aria-hidden="true">
          ✎
        </span>
        <div className="dsh-opencode-pet__sr" role="status" aria-live="polite" aria-atomic="true">
          {announcement}
        </div>
        <button
          ref={stageRef}
          type="button"
          className="dsh-opencode-pet__stage"
          aria-label={current ? `${current.name}, ${current.caption}. Open pet settings.` : "OpenCode Pet is waking up"}
          title="Click to customize · drag to move"
          aria-expanded={open}
          aria-haspopup="dialog"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
          onClick={(event) => {
            // Pointer users toggle in finishDrag; this covers keyboard activation.
            if (event.detail === 0) toggle()
          }}
        >
          <canvas ref={canvasRef} className="dsh-opencode-pet__canvas" aria-hidden="true" />
        </button>
        <div className="dsh-opencode-pet__label" data-tone={tone ?? "info"}>
          {label}
        </div>
        {open && current ? (
          <div
            className="dsh-opencode-pet__panel"
            role="dialog"
            aria-label="OpenCode Pet settings"
            data-align={approximateLeft < 300 ? "left" : "right"}
            data-below={approximateTop < 380 ? "true" : "false"}
          >
            <div className="dsh-opencode-pet__head">
              <span className="dsh-opencode-pet__title">OpenCode Pet</span>
              <button type="button" className="dsh-opencode-pet__close" aria-label="Close pet settings" disabled={busy} onClick={() => setOpen(false)}>
                ×
              </button>
            </div>
            <p className="dsh-opencode-pet__section">Character</p>
            <div className="dsh-opencode-pet__grid" role="group" aria-label="Character">
              {SPECIES.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="dsh-opencode-pet__choice"
                  aria-pressed={current.species === id}
                  disabled={busy}
                  onClick={() => void send({ action: "species", species: id })}
                >
                  {nameOf(id)}
                </button>
              ))}
            </div>
            <form className="dsh-opencode-pet__form" onSubmit={(event) => void rename(event)}>
              <label className="dsh-opencode-pet__section" htmlFor="dsh-opencode-pet-name">
                Pet name
              </label>
              <div className="dsh-opencode-pet__row">
                <input
                  id="dsh-opencode-pet-name"
                  className="dsh-opencode-pet__input"
                  value={nameDraft}
                  maxLength={16}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => setNameDraft(event.target.value)}
                />
                <button type="submit" className="dsh-opencode-pet__save" disabled={busy || !nameDraft.trim()}>
                  Save
                </button>
              </div>
            </form>
            <button
              type="button"
              className="dsh-opencode-pet__motion"
              aria-pressed={paused}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? "Resume animation" : "Pause animation"}
            </button>
            {notice ? (
              <div className="dsh-opencode-pet__notice" role="alert">
                {notice}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    )
  }

  return {
    inject: ["slots"],
    apply(ctx) {
      ctx.slots.inject("shell.overlay", () =>
        ctx.slots.register({ name: "shell.overlay", id: "opencode-pet.overlay", order: 60 }, PetOverlay),
      )
    },
  }
}
