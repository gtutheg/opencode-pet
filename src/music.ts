// What is playing on this computer, from the Windows media controls (the ones
// behind the volume flyout). Read locally; nothing is stored or sent anywhere.
import { spawn, type ChildProcess } from "node:child_process"

export interface Song {
  title: string
  artist: string
}

/** Stop reading when nobody has asked for this long. */
const UNUSED = 30_000
const LIMIT = 60

// Windows PowerShell 5.1 can call the WinRT API directly. Single quotes only: the
// script travels as one command line argument.
const script = (parent: number) => `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*' } | Select-Object -First 1
function Await($operation, $type) { $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation)); [void]$task.Wait(3000); $task.Result }
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$manager = Await ($managerType::RequestAsync()) $managerType
while (Get-Process -Id ${parent}) {
  $session = $manager.GetCurrentSession()
  $line = '{}'
  if ($session -and $session.GetPlaybackInfo().PlaybackStatus -eq 'Playing') {
    $media = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime])
    $line = ConvertTo-Json -Compress @{ title = [string]$media.Title; artist = [string]$media.Artist }
  }
  [Console]::Out.WriteLine($line)
  Start-Sleep -Seconds 3
}
`

/** Turns one line from the script into a song, if something is playing. */
export function parseSong(line: string): Song | undefined {
  try {
    const raw = JSON.parse(line) as { title?: unknown; artist?: unknown }
    const clean = (value: unknown) =>
      typeof value === "string" ? [...value.replace(/\p{C}/gu, "").trim()].slice(0, LIMIT).join("") : ""
    const title = clean(raw.title)
    return title ? { title, artist: clean(raw.artist) } : undefined
  } catch {
    return undefined
  }
}

let child: ChildProcess | undefined
let song: Song | undefined
let asked = 0

export function stopMusic() {
  child?.kill()
  child = undefined
  song = undefined
}

/** The current song. The first call starts the reader, so it answers a moment later. */
export function playing(): Song | undefined {
  asked = Date.now()
  if (child || process.platform !== "win32") return song
  const reader = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script(process.pid)], {
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  })
  child = reader
  let pending = ""
  reader.stdout!.setEncoding("utf8").on("data", (chunk: string) => {
    const lines = (pending + chunk).split("\n")
    pending = lines.pop()!
    if (lines.length) song = parseSong(lines.at(-1)!)
    if (Date.now() - asked > UNUSED) stopMusic()
  })
  // A missing or blocked PowerShell only means there is no music to show.
  reader.on("error", () => {})
  reader.on("exit", () => {
    if (child === reader) child = undefined
  })
  reader.unref()
  return song
}
