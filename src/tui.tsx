/** @jsxImportSource @opentui/solid */
import type { TuiPlugin, TuiPluginModule, TuiThemeCurrent } from "@opencode-ai/plugin/tui"
import { createSignal, Show } from "solid-js"
import { care, cleanName, levelOf, SPECIES, tick, type Care, type Pet } from "./core/pet.ts"
import { bar, card, sprite } from "./core/view.ts"
import { load, update } from "./store.ts"

const REFRESH = 2_000

const tui: TuiPlugin = async (api) => {
  const [pet, setPet] = createSignal<Pet>()
  const [blink, setBlink] = createSignal(false)
  let level: number | undefined
  let frame = 0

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
        <api.ui.DialogAlert title="Your pet" message={card(current)} onConfirm={() => api.ui.dialog.clear()} />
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
          <text fg={props.theme.accent}>{sprite(current(), blink()).join("\n")}</text>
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
                <text fg={ctx.theme.current.accent}>{sprite(current(), blink()).join("\n")}</text>
                <text fg={ctx.theme.current.textMuted}>{current().name} · /pet</text>
              </box>
            )}
          </Show>
        )
      },
    },
  })

  await refresh()
  const timer = setInterval(() => {
    frame++
    setBlink(frame % 4 === 0)
    void refresh()
  }, REFRESH)
  api.lifecycle.onDispose(() => clearInterval(timer))
}

const plugin: TuiPluginModule & { id: string } = { id: "opencode-pet", tui }

export default plugin
