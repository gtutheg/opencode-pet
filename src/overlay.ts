// The pet in its own window, on top of every program (Windows). PowerShell draws
// it with WPF: XAML frames go in on stdin, mouse events come back on stdout.
import { spawn, type ChildProcess } from "node:child_process"
import { createStage, type Pointer, type Screen, type Target, type View } from "./overlay-stage.ts"
import type { Place } from "./core/pet.ts"

const FRAME = 90
const LOOK = 500
const RETRY = 10_000

// Single quotes only: the script travels as one command line argument.
export const script = `
$ErrorActionPreference = 'SilentlyContinue'
$utf8 = New-Object Text.UTF8Encoding $false
$reader = New-Object IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$out = New-Object IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$out.AutoFlush = $true
function Send-Event($value) { $out.WriteLine((ConvertTo-Json -Compress -Depth 4 $value)) }

$mine = $false
$mutex = New-Object Threading.Mutex $true, 'Local\\opencode-pet-overlay', ([ref]$mine)
if (-not $mine) { Send-Event @{ type = 'busy' }; exit }

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms

# An owner of tool window style keeps the pet out of Alt+Tab.
$owner = New-Object Windows.Window
$owner.WindowStyle = 'ToolWindow'; $owner.ShowInTaskbar = $false; $owner.Width = 1; $owner.Height = 1; $owner.Left = -20000; $owner.Top = -20000
$owner.Show(); $owner.Hide()

function New-Panel($target) {
  $window = New-Object Windows.Window
  $window.WindowStyle = 'None'; $window.AllowsTransparency = $true; $window.Background = 'Transparent'
  $window.Topmost = $true; $window.ShowInTaskbar = $false; $window.ShowActivated = $false; $window.ResizeMode = 'NoResize'
  $window.Owner = $owner; $window.Tag = $target; $window.Cursor = 'Hand'
  $window.Add_MouseLeftButtonDown({ param($sender, $e)
    $p = Get-Pointer $sender $e
    $alt = ([Windows.Forms.Control]::ModifierKeys -band [Windows.Forms.Keys]::Alt) -ne 0
    [void]$sender.CaptureMouse()
    Send-Event @{ type = 'down'; target = $sender.Tag; x = $p.X; y = $p.Y; alt = $alt }
  })
  $window.Add_MouseMove({ param($sender, $e)
    if ($sender.IsMouseCaptured) { $p = Get-Pointer $sender $e; Send-Event @{ type = 'move'; x = $p.X; y = $p.Y } }
  })
  $window.Add_MouseLeftButtonUp({ param($sender, $e) $sender.ReleaseMouseCapture() })
  $window.Add_LostMouseCapture({ Send-Event @{ type = 'up' } })
  $window
}

function Get-Pointer($window, $e) {
  $device = $window.PointToScreen($e.GetPosition($window))
  [Windows.PresentationSource]::FromVisual($window).CompositionTarget.TransformFromDevice.Transform($device)
}

function Show-Panel($window, $panel) {
  if ($null -eq $panel) { $window.Hide(); return }
  $window.Left = $panel.x; $window.Top = $panel.y; $window.Width = $panel.w; $window.Height = $panel.h
  $window.Content = [Windows.Markup.XamlReader]::Parse($panel.xaml)
  if (-not $window.IsVisible) { $window.Show() }
}

$pet = New-Panel 'pet'
$label = New-Panel 'speed'

$p = [Windows.SystemParameters]
$work = $p::WorkArea
Send-Event @{ type = 'screen'
  all = @{ x = $p::VirtualScreenLeft; y = $p::VirtualScreenTop; w = $p::VirtualScreenWidth; h = $p::VirtualScreenHeight }
  work = @{ x = $work.X; y = $work.Y; w = $work.Width; h = $work.Height } }

$script:next = $reader.ReadLineAsync()
$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(15)
$timer.Add_Tick({
  if (-not $script:next.IsCompleted) { return }
  $last = $null
  while ($script:next.IsCompleted) {
    $last = $script:next.Result
    if ($null -eq $last) { [Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown(); return }
    $script:next = $reader.ReadLineAsync()
  }
  $frame = ConvertFrom-Json $last
  Show-Panel $pet $frame.pet
  Show-Panel $label $frame.label
})
$timer.Start()
[Windows.Threading.Dispatcher]::Run()
`

export interface Source {
  /** The pet as it is now, or `undefined` while it should stay inside the app. */
  view(): Promise<View | undefined>
  save(target: Target, place: Place): void
}

/** Watches the chosen mode and keeps the window open while it asks for one. */
export function startOverlay(source: Source) {
  const stage = createStage((target, place) => source.save(target, place))
  let child: ChildProcess | undefined
  let view: View | undefined
  let looked = 0
  let failed = 0
  let looking = false

  const close = () => {
    child?.stdin?.end()
    child = undefined
  }

  const paint = () => {
    if (!child?.stdin?.writable || !view || child.stdin.writableLength > 0) return
    const frame = stage.frame(view, Date.now())
    if (frame) child.stdin.write(JSON.stringify(frame) + "\n")
  }

  const open = () => {
    const window = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", script], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    })
    child = window
    let pending = ""
    window.stdout!.setEncoding("utf8").on("data", (chunk: string) => {
      const lines = (pending + chunk).split("\n")
      pending = lines.pop()!
      for (const line of lines) {
        let event: Pointer | ({ type: "screen" } & Screen) | { type: "busy" }
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        // Another OpenCode process already shows the window.
        if (event.type === "busy") failed = Date.now()
        else if (event.type === "screen") stage.resize(event)
        else stage.pointer(event, Date.now())
        paint()
      }
    })
    window.stdin!.on("error", () => {})
    window.on("error", () => (failed = Date.now()))
    window.on("exit", () => {
      if (child !== window) return
      child = undefined
      failed = Date.now()
    })
    window.unref()
  }

  const tick = async () => {
    if (Date.now() - looked >= LOOK && !looking) {
      looked = Date.now()
      looking = true
      view = await source.view().catch(() => view)
      looking = false
      if (!view) close()
      else if (!child && Date.now() - failed >= RETRY) open()
    }
    paint()
  }

  const timer = process.platform === "win32" ? setInterval(() => void tick(), FRAME) : undefined
  timer?.unref()
  return () => {
    clearInterval(timer)
    close()
  }
}
