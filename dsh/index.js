// Host half of the DeepSeek Harness adapter. It follows DSH agent and tool
// events, persists the chosen pet, and serves one tiny JSON endpoint to the
// browser overlay. Nothing leaves the local machine.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { startOverlay } from "../src/overlay.ts"
import { createBrain } from "./core.js"

export const ROUTE = "/opencode-pet/state"
/** The web carrier is required: the Client half polls ROUTE for its snapshots. */
export const inject = ["webServer"]

export function statePath(env = process.env) {
  if (env.OPENCODE_PET_DSH_STATE) return env.OPENCODE_PET_DSH_STATE
  const data = env.XDG_DATA_HOME || join(homedir(), ".local", "share")
  return join(data, "opencode-pet", "dsh.json")
}

async function body(req, limit = 8192) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) {
      const error = new Error("Request is too large.")
      error.status = 413
      throw error
    }
    chunks.push(chunk)
  }
  return chunks.length ? Buffer.concat(chunks) : Buffer.alloc(0)
}

function reply(res, status, value, head = false) {
  const text = JSON.stringify(value)
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(text),
  })
  res.end(head ? undefined : text)
}

function cleanPlace(value) {
  if (!value || typeof value !== "object") return undefined
  const { x, bottom } = value
  const sane = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0
  return sane(x) && sane(bottom) ? { x: Math.round(x), bottom: Math.round(bottom) } : undefined
}

export function apply(ctx) {
  const brain = createBrain()
  const file = statePath()
  /** Choices made in the native window's hover toolbar and its saved places. */
  const preferences = { pinned: true, focusOnly: false }

  const ready = (async () => {
    try {
      const saved = JSON.parse(await readFile(file, "utf8"))
      brain.restore(saved)
      preferences.pinned = saved.overlayUnpinned !== true
      preferences.focusOnly = saved.overlayFocusOnly === true
      preferences.windowPlace = cleanPlace(saved.windowPlace)
      preferences.windowSpeedPlace = cleanPlace(saved.windowSpeedPlace)
    } catch (error) {
      if (error?.code !== "ENOENT") console.warn(`opencode-pet (DSH): could not read ${file}: ${error.message}`)
    }
  })()

  let writes = Promise.resolve()
  const save = () => {
    const pet = {
      ...brain.getPet(),
      ...(!preferences.pinned && { overlayUnpinned: true }),
      ...(preferences.focusOnly && { overlayFocusOnly: true }),
      ...(preferences.windowPlace && { windowPlace: preferences.windowPlace }),
      ...(preferences.windowSpeedPlace && { windowSpeedPlace: preferences.windowSpeedPlace }),
    }
    writes = writes
      .catch(() => {})
      .then(async () => {
        await ready
        await mkdir(dirname(file), { recursive: true })
        const temp = `${file}.${process.pid}.tmp`
        await writeFile(temp, `${JSON.stringify(pet, null, 2)}\n`, "utf8")
        await rename(temp, file)
      })
      .catch((error) => console.warn(`opencode-pet (DSH): could not save ${file}: ${error.message}`))
    return writes
  }

  // On Windows the pet gets its own always-on-top WPF window, shared with the
  // OpenCode adapter and free to be dragged anywhere on the desktop.
  let native = process.platform === "win32" && process.env.OPENCODE_PET_DSH_NATIVE !== "0"
  let stopNative = () => {}
  if (native) {
    try {
      stopNative = startOverlay({
        hostNames: ["DeepSeek Harness"],
        async view() {
          await ready
          const snap = brain.snapshot(Date.now())
          return {
            name: snap.name,
            species: snap.species,
            pose: snap.pose,
            caption: snap.caption,
            speeds: {},
            speed: snap.speed,
            ...(preferences.windowPlace && { windowPlace: preferences.windowPlace }),
            ...(preferences.windowSpeedPlace && { windowSpeedPlace: preferences.windowSpeedPlace }),
          }
        },
        save(target, place) {
          preferences[target === "pet" ? "windowPlace" : "windowSpeedPlace"] = place
          void save()
        },
        settings() {
          return { pinned: preferences.pinned, focusOnly: preferences.focusOnly }
        },
        updateSettings(patch) {
          if (patch.pinned !== undefined) preferences.pinned = patch.pinned
          if (patch.focusOnly !== undefined) preferences.focusOnly = patch.focusOnly
          void save()
        },
      })
      ctx.effect(() => () => stopNative())
    } catch (error) {
      native = false
      console.warn(`opencode-pet (DSH): native window unavailable, using the in-app overlay: ${error.message}`)
    }
  }
  const snapshot = () => ({ ...brain.snapshot(Date.now()), native })

  ctx.on("tools/execute", async (exec, next) => {
    const name = typeof exec?.name === "string" ? exec.name : ""
    if (!brain.toolStart(name)) return next()
    try {
      return await next()
    } finally {
      brain.toolEnd(name)
    }
  })

  ctx.on("agent/status", (payload) => {
    if (payload?.agent?.id === undefined) return
    brain.agentStatus(String(payload.agent.id), payload.status)
  })

  ctx.on("agent/error", (payload) => {
    const error = payload?.error
    // Cancelling a turn is not a fault.
    if (error?.name === "AbortError" || error?.code === "ABORTED" || error?.code === "ABORT_ERR") return
    brain.error(error)
  })

  ctx.on("agent/assistant-stream", (payload) => {
    const frame = payload?.frame
    if (!frame) return
    const attempt = String(frame.attemptId ?? payload.agent?.id ?? "default")
    if (frame.type === "chunk") {
      const at = typeof frame.time === "number" ? frame.time : Date.now()
      const chunk = frame.chunk
      if (chunk?.type === "text-delta") brain.delta(attempt, chunk.text, false, at)
      else if (chunk?.type === "reasoning-delta") brain.delta(attempt, chunk.text, true, at)
      else if (chunk?.type === "usage") brain.usage(attempt, chunk.usage)
    } else if (frame.type === "end") {
      brain.end(attempt, frame.outcome?.kind ?? "abandoned")
    }
  })

  ctx.effect(() =>
    ctx.webServer.register({
      kind: "exact",
      path: ROUTE,
      // Only the pet's name, chosen character and current pose are exposed.
      // Keeping this anonymous lets the Electron page reach it through its
      // fetch bridge; connection source checks still apply to HTTP callers.
      auth: "anonymous",
      async handler(req, res) {
        await ready
        try {
          if (req.method === "GET" || req.method === "HEAD") {
            reply(res, 200, snapshot(), req.method === "HEAD")
            return
          }
          if (req.method !== "POST") {
            res.setHeader("allow", "GET, HEAD, POST")
            reply(res, 405, { error: "Method not allowed." })
            return
          }
          let input
          try {
            input = JSON.parse((await body(req)).toString("utf8") || "{}")
          } catch (error) {
            reply(res, error.status ?? 400, { error: error.status ? error.message : "Expected a JSON body." })
            return
          }
          if (input?.action === "species") {
            if (!brain.choose(input.species)) return reply(res, 400, { error: "Unknown character." })
            await save()
          } else if (input?.action === "rename") {
            if (!brain.rename(input.name)) return reply(res, 400, { error: "That name is empty." })
            await save()
          } else {
            reply(res, 400, { error: "Unknown action." })
            return
          }
          reply(res, 200, snapshot())
        } catch (error) {
          reply(res, 500, { error: error instanceof Error ? error.message : String(error) })
        }
      },
    }),
  )
}
