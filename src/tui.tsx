/** @jsxImportSource @opentui/solid */
import type { TuiPlugin, TuiPluginModule, TuiThemeCurrent } from "@opencode-ai/plugin/tui"
import { createSignal, For, Show } from "solid-js"
import { care, cleanName, levelOf, SPECIES, tick, type Care, type Pet } from "./core/pet.ts"
import { poseAt, problemAt, rest, step, type Pose, type Signal } from "./core/pose.ts"
import { measure, silent, speedLabel, type SpeedSignal } from "./core/speed.ts"
import { bar, caption, FRAMES, sizeFor, sprite, summary, type Size } from "./core/view.ts"
import { load, update } from "./store.ts"

const REFRESH = 2_000
const FRAME = 150

function Portrait(props: { pet: Pet; pose: Pose; frame: number; size: Size }) {
  return (
    <box flexDirection="column" flexShrink={0}>
      <For each={sprite(props.pet.species, props.pose, props.frame, props.size)}>
        {(row) => (
          <text>
            <For each={row}>{(run) => <span style={{ fg: run.fg, bg: run.bg }}>{run.text}</span>}</For>
          </text>
        )}
      </For>
    </box>
  )
}

const tui: TuiPlugin = async (api) => {
  const [pet, setPet] = createSignal<Pet>()
  const [pose, setPose] = createSignal<Pose>("idle")
  const [problem, setProblem] = createSignal<string>()
  const [frame, setFrame] = createSignal(0)
  let activity = rest
  let meter = silent
  const [speed, setSpeed] = createSignal(speedLabel(silent, 0))
  const count = (next: SpeedSignal) => {
    meter = measure(meter, next)
    setSpeed(speedLabel(meter, Date.now()))
  }
  const reasoning = new Set<string>()
  let level: number | undefined
  let ticks = 0
  const size = () => sizeFor(api.renderer.height)

  const signal = (next: Signal) => {
    activity = step(activity, next, Date.now())
    setPose(poseAt(activity, Date.now()))
    setProblem(problemAt(activity, Date.now()))
  }

  api.event.on("session.status", ({ properties: { sessionID: session, status } }) => {
    if (status.type === "retry") signal({ type: "retry", session, message: status.message, until: status.next })
    else signal({ type: status.type === "idle" ? "idle" : "busy", session })
  })
  api.event.on("session.idle", ({ properties }) => signal({ type: "idle", session: properties.sessionID }))
  api.event.on("session.error", ({ properties }) => {
    if (properties.error?.name !== "MessageAbortedError") {
      const data = properties.error?.data as { message?: string } | undefined
      signal({ type: "error", session: properties.sessionID, message: data?.message })
    }
  })
  api.event.on("message.part.delta", ({ properties: p }) => {
    signal({ type: "recovered", session: p.sessionID })
    count({ type: "delta", message: p.messageID, text: p.delta, reasoning: reasoning.has(p.partID), at: Date.now() })
  })
  api.event.on("message.updated", ({ properties: { info } }) => {
    if (info.role !== "assistant" || !info.time.completed) return
    const { output, reasoning } = info.tokens
    count({ type: "done", message: info.id, output, reasoning, at: info.time.completed })
  })
  api.event.on("message.part.updated", ({ properties: { part } }) => {
    if (part.type === "reasoning") reasoning.add(part.id)
    if (part.type === "tool" && part.state.status === "running") signal({ type: "tool", session: part.sessionID })
    if (part.type === "reasoning" && !part.time.end) signal({ type: "think", session: part.sessionID })
  })

  const toast = (message: string, variant: "info" | "success" | "warning" | "error" = "info") =>
    api.ui.toast({ title: "Pet", message, variant })

  const show = (next: Pet) => {
    const now = levelOf(next.xp)
    if (level !== undefined && now > level) toast(`${next.name} reached level ${now}!`, "success")
    level = now
    setPet(next)
  }

  const refresh = async () => {
    // An unreadable file keeps the last good frame; commands report errors.
    await load().then(show, () => {})
  }

  const failed = (error: unknown) => toast(`Could not save the pet: ${error}`, "error")

  const act = async (action: Care) => {
    try {
      const result = await update((current, now) => care(current, action, now))
      show(result.pet)
      toast(result.message, result.ok ? "success" : "warning")
    } catch (error) {
      failed(error)
    }
  }

  const change = async (patch: Partial<Pick<Pet, "name" | "species">>, message: string) => {
    try {
      const result = await update((current, now) => ({ pet: { ...tick(current, now), ...patch } }))
      show(result.pet)
      toast(message, "success")
    } catch (error) {
      failed(error)
    }
  }

  const status = async () => {
    try {
      const current = await load()
      api.ui.dialog.replace(() => (
        <box flexDirection="column" alignItems="center" paddingBottom={1}>
            <Show when={size()}>{(fit) => <Portrait pet={current} pose={pose()} frame={frame()} size={fit()} />}</Show>
            <text fg={api.theme.current.text}>{summary(current).join("\n")}</text>
            <text fg={api.theme.current.textMuted}>esc to close</text>
        </box>
      ))
    } catch (error) {
      toast(`Could not read the pet: ${error}`, "error")
    }
  }

  const rename = () =>
    api.ui.dialog.replace(() => (
      <api.ui.DialogPrompt
        title="Rename your pet"
        value={pet()?.name}
        onCancel={() => api.ui.dialog.clear()}
        onConfirm={(value) => {
          api.ui.dialog.clear()
          const name = cleanName(value)
          if (name) void change({ name }, `Say hello to ${name}.`)
        }}
      />
    ))

  const species = () =>
    api.ui.dialog.replace(() => (
      <api.ui.DialogSelect
        title="Choose a species"
        current={pet()?.species}
        options={SPECIES.map((value) => ({ title: value, value }))}
        onSelect={(option) => {
          api.ui.dialog.clear()
          void change({ species: option.value }, `Your pet is now a ${option.value}.`)
        }}
      />
    ))

  const command = (slash: string, title: string, run: () => unknown) => ({
    name: `pet.${slash}`,
    title,
    category: "Pet",
    namespace: "palette",
    slashName: slash,
    run() {
      void run()
    },
  })

  api.keymap.registerLayer({
    commands: [
      command("pet", "Pet: status", status),
      command("pet-feed", "Pet: feed", () => act("feed")),
      command("pet-play", "Pet: play", () => act("play")),
      command("pet-nap", "Pet: nap", () => act("nap")),
      command("pet-rename", "Pet: rename", rename),
      command("pet-species", "Pet: choose species", species),
    ],
  })

  const Sidebar = (props: { theme: TuiThemeCurrent }) => (
    <Show when={pet()}>
      {(current) => (
        <box flexDirection="column">
          <text fg={props.theme.text}>
            <b>{current().name}</b> Lv {levelOf(current().xp)}
          </text>
          <Show when={size()}>{(fit) => <Portrait pet={current()} pose={pose()} frame={frame()} size={fit()} />}</Show>
          {/* One line: a short terminal clips whatever follows it. */}
          <text fg={pose() === "error" ? props.theme.error : props.theme.accent}>
            {speed()} · {caption(current(), pose(), problem())}
          </text>
          <text fg={props.theme.textMuted}>Full {bar(current().fullness)}</text>
          <text fg={props.theme.textMuted}>Nrg  {bar(current().energy)}</text>
          <text fg={props.theme.textMuted}>Joy  {bar(current().happiness)}</text>
        </box>
      )}
    </Show>
  )

  api.slots.register({
    // Built-in sidebar blocks use 100-500, so the pet sits below them.
    order: 600,
    slots: {
      sidebar_content(ctx) {
        return <Sidebar theme={ctx.theme.current} />
      },
      home_bottom(ctx) {
        return (
          <Show when={pet()}>
            {(current) => (
              <box alignItems="center" paddingTop={1} flexShrink={0}>
                <Show when={size()}>{(fit) => <Portrait pet={current()} pose={pose()} frame={frame()} size={fit()} />}</Show>
                <text fg={ctx.theme.current.textMuted}>
                  {current().name} · {caption(current(), pose(), problem())} · /pet
                </text>
              </box>
            )}
          </Show>
        )
      },
    },
  })

  await refresh()
  const timer = setInterval(() => {
    ticks++
    setFrame(ticks % FRAMES)
    setPose(poseAt(activity, Date.now()))
    setProblem(problemAt(activity, Date.now()))
    setSpeed(speedLabel(meter, Date.now()))
    if (ticks % Math.round(REFRESH / FRAME) === 0) void refresh()
  }, FRAME)
  api.lifecycle.onDispose(() => clearInterval(timer))
}

const plugin: TuiPluginModule & { id: string } = { id: "opencode-pet", tui }

export default plugin
