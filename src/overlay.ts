// The pet in its own window, on top of every program (Windows). PowerShell draws
// it with WPF: XAML frames go in on stdin, mouse events come back on stdout.
import { spawn, type ChildProcess } from "node:child_process"
import { createStage, type Pointer, type Screen, type Target, type View } from "./overlay-stage.ts"
import type { Place } from "./core/pet.ts"

/** On the way home the window moves, which needs more frames than the figure does. */
const MOVING = 33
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

# Foreground process name, used by the Only here option.
$q = [char]34
$nativeCode = 'using System; using System.Runtime.InteropServices; public class PetNative { [DllImport(' + $q + 'user32.dll' + $q + ')] public static extern IntPtr GetForegroundWindow(); [DllImport(' + $q + 'user32.dll' + $q + ')] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid); }'
Add-Type -TypeDefinition $nativeCode
function Get-ForegroundName {
  $handle = [PetNative]::GetForegroundWindow()
  if ($handle -eq [IntPtr]::Zero) { return '' }
  $fgPid = [uint32]0
  [void][PetNative]::GetWindowThreadProcessId($handle, [ref]$fgPid)
  try { return [Diagnostics.Process]::GetProcessById([int]$fgPid).ProcessName } catch { return '' }
}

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
    $alt = ([Windows.Forms.Control]::ModifierKeys -band [Windows.Forms.Keys]::Alt) -ne 0
    Start-Drag $sender $alt
  })
  $window
}

# The hover toolbar lives in its own tiny transparent window and never takes focus.
function New-Brush($hex) {
  New-Object Windows.Media.SolidColorBrush ([Windows.Media.ColorConverter]::ConvertFromString($hex))
}
$script:inkBrush = New-Brush '#111726'
$script:mutedBrush = New-Brush '#c9d4e5'
$script:accentBrush = New-Brush '#4ee6ff'
$script:panelBrush = New-Brush '#f21b2233'
$script:panelBorder = New-Brush '#3a4a66'

function New-ToolButton($label, $action, $tip) {
  $button = New-Object Windows.Controls.Button
  $button.Content = $label
  $button.Tag = $action
  $button.ToolTip = $tip
  $button.Height = 24
  $button.MinWidth = 79
  $button.Padding = New-Object Windows.Thickness 7,0,7,0
  $button.Margin = New-Object Windows.Thickness 2,0,2,0
  $button.FontSize = 11
  $button.FontFamily = New-Object Windows.Media.FontFamily 'Segoe UI'
  $button.Foreground = $script:mutedBrush
  $button.Background = [Windows.Media.Brushes]::Transparent
  $button.BorderThickness = New-Object Windows.Thickness 0
  $button.Cursor = [Windows.Forms.Cursors]::Hand
  $button.Focusable = $false
  $button.Add_Click({ param($sender, $event) Send-Event @{ type = 'command'; action = $sender.Tag } })
  $button
}

$toolsWindow = New-Object Windows.Window
$toolsWindow.WindowStyle = 'None'; $toolsWindow.AllowsTransparency = $true; $toolsWindow.Background = 'Transparent'
$toolsWindow.Topmost = $true; $toolsWindow.ShowInTaskbar = $false; $toolsWindow.ShowActivated = $false; $toolsWindow.ResizeMode = 'NoResize'
$toolsWindow.Owner = $owner; $toolsWindow.Tag = 'tools'; $toolsWindow.Focusable = $false
$toolPanel = New-Object Windows.Controls.StackPanel
$toolPanel.Orientation = [Windows.Controls.Orientation]::Horizontal
$toolPanel.VerticalAlignment = [Windows.VerticalAlignment]::Center
$toolBorder = New-Object Windows.Controls.Border
$toolBorder.Background = $script:panelBrush
$toolBorder.BorderBrush = $script:panelBorder
$toolBorder.BorderThickness = New-Object Windows.Thickness 1
$toolBorder.CornerRadius = New-Object Windows.CornerRadius 10
$toolBorder.Padding = New-Object Windows.Thickness 2,0,2,0
$pinButton = New-ToolButton 'Pin' 'pin' 'Keep the pet above other windows'
$focusButton = New-ToolButton 'Only here' 'focus' 'Show the pet only while the host app is focused'
[void]$toolPanel.Children.Add($pinButton)
[void]$toolPanel.Children.Add($focusButton)
$toolBorder.Child = $toolPanel
$toolsWindow.Content = $toolBorder

function Set-ToolButton($button, $active, $label) {
  $button.Content = $label
  if ($active) {
    $button.Background = $script:accentBrush
    $button.Foreground = $script:inkBrush
    $button.FontWeight = [Windows.FontWeights]::SemiBold
  } else {
    $button.Background = [Windows.Media.Brushes]::Transparent
    $button.Foreground = $script:mutedBrush
    $button.FontWeight = [Windows.FontWeights]::Normal
  }
}

function Update-Tools($frame, $visible) {
  if (-not $visible -or $null -eq $frame.tools) {
    if ($toolsWindow.IsVisible) { $toolsWindow.Hide() }
    return
  }
  $toolsWindow.Topmost = [bool]$frame.pinned
  $toolsWindow.Left = $frame.tools.x
  $toolsWindow.Top = $frame.tools.y
  $toolsWindow.Width = $frame.tools.w
  $toolsWindow.Height = $frame.tools.h
  Set-ToolButton $pinButton ([bool]$frame.pinned) $(if ($frame.pinned) { 'Pinned' } else { 'Pin' })
  Set-ToolButton $focusButton ([bool]$frame.focusOnly) 'Only here'
  if (-not $toolsWindow.IsVisible) { $toolsWindow.Show() }
}

function Test-Hover {
  $at = [Windows.Forms.Cursor]::Position
  $windows = @($pet, $toolsWindow)
  if ($script:hovered) { $windows += $label }
  foreach ($window in $windows) {
    if (-not $window.IsVisible) { continue }
    $point = [Windows.PresentationSource]::FromVisual($window).CompositionTarget.TransformFromDevice.Transform((New-Object Windows.Point $at.X, $at.Y))
    if ($point.X -ge ($window.Left - 6) -and $point.X -le ($window.Left + $window.Width + 6) -and $point.Y -ge ($window.Top - 6) -and $point.Y -le ($window.Top + $window.Height + 6)) { return $true }
  }
  return $false
}

function Update-Hover {
  $now = Test-Hover
  if ($now -ne $script:hovered) {
    $script:hovered = $now
    Send-Event @{ type = 'hover'; hovered = $now }
  }
}

# The mouse in the units windows are placed in.
function Get-Cursor($window) {
  $at = [Windows.Forms.Cursor]::Position
  [Windows.PresentationSource]::FromVisual($window).CompositionTarget.TransformFromDevice.Transform((New-Object Windows.Point $at.X, $at.Y))
}
function Test-Button { ([Windows.Forms.Control]::MouseButtons -band [Windows.Forms.MouseButtons]::Left) -ne 0 }

# A dragged window follows the mouse right here. A round trip per mouse move falls
# behind and replays the drag long after the button is up.
$script:drag = $null
$script:drags = 0
function Start-Drag($window, $alt) {
  # The speed label only moves with Alt.
  if ($window.Tag -eq 'speed' -and -not $alt) { return }
  $at = Get-Cursor $window
  $script:drag = @{ window = $window; x = $at.X; y = $at.Y; left = $window.Left; top = $window.Top; endX = $at.X; endY = $at.Y }
  Send-Event @{ type = 'down'; target = $window.Tag; x = $at.X; y = $at.Y; alt = $alt }
}
function Update-Drag {
  if ($null -eq $script:drag) { return }
  $d = $script:drag
  if (Test-Button) {
    $at = Get-Cursor $d.window
    $d.endX = $at.X; $d.endY = $at.Y
    $d.window.Left = $d.left + $at.X - $d.x
    $d.window.Top = $d.top + $at.Y - $d.y
    return
  }
  $script:drag = $null
  $script:drags++
  Send-Event @{ type = 'move'; x = $d.endX; y = $d.endY }
  Send-Event @{ type = 'up' }
}

function Show-Panel($window, $panel, $current) {
  $held = $null -ne $script:drag -and $script:drag.window -eq $window
  if ($null -eq $panel) { if (-not $held) { $window.Hide() }; return }
  # The mouse owns a held window, and frames from before the drop know the old spot.
  if (-not $held -and $current) { $window.Left = $panel.x; $window.Top = $panel.y }
  $window.Width = $panel.w; $window.Height = $panel.h
  $window.Content = [Windows.Markup.XamlReader]::Parse($panel.xaml)
  if (-not $window.IsVisible) { $window.Show() }
}

$pet = New-Panel 'pet'
$label = New-Panel 'speed'
$script:hovered = $false
$script:foreground = ''

$p = [Windows.SystemParameters]
$work = $p::WorkArea
Send-Event @{ type = 'screen'
  all = @{ x = $p::VirtualScreenLeft; y = $p::VirtualScreenTop; w = $p::VirtualScreenWidth; h = $p::VirtualScreenHeight }
  work = @{ x = $work.X; y = $work.Y; w = $work.Width; h = $work.Height } }

$script:next = $reader.ReadLineAsync()
$script:foreground = Get-ForegroundName
Send-Event @{ type = 'foreground'; name = $script:foreground }
$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(15)
$timer.Add_Tick({
  Update-Drag
  Update-Hover
  $script:watch = ($script:watch + 1) % 10
  if ($script:watch -eq 0) {
    $name = Get-ForegroundName
    if ($name -ne $script:foreground) {
      $script:foreground = $name
      Send-Event @{ type = 'foreground'; name = $name }
    }
  }
  if (-not $script:next.IsCompleted) { return }
  $last = $null
  while ($script:next.IsCompleted) {
    $last = $script:next.Result
    if ($null -eq $last) { [Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown(); return }
    $script:next = $reader.ReadLineAsync()
  }
  $frame = ConvertFrom-Json $last
  $current = $frame.drags -ge $script:drags
  $allow = (-not [bool]$frame.focusOnly) -or [bool]$frame.hostFocused
  if ($allow) {
    $pet.Topmost = [bool]$frame.pinned
    $label.Topmost = [bool]$frame.pinned
    Show-Panel $pet $frame.pet $current
    Show-Panel $label $frame.label $current
    Update-Tools $frame $true
  } else {
    $pet.Hide()
    $label.Hide()
    Update-Tools $frame $false
  }
})
$timer.Start()
[Windows.Threading.Dispatcher]::Run()
`

export interface OverlaySettings {
  /** Stay above normal windows. */
  pinned: boolean
  /** Hide the overlay whenever the host app is not the foreground process. */
  focusOnly: boolean
}

export interface Source {
  /** The pet as it is now, or `undefined` while it should stay inside the app. */
  view(): Promise<View | undefined>
  save(target: Target, place: Place): void
  /** Process names (without .exe) whose foreground window counts as this host app. */
  hostNames?: readonly string[]
  /** Current choices of the hover toolbar. */
  settings?: () => OverlaySettings | Promise<OverlaySettings>
  updateSettings?: (patch: Partial<OverlaySettings>) => void | Promise<void>
}

/** Watches the chosen mode and keeps the window open while it asks for one. */
export function startOverlay(source: Source) {
  const stage = createStage((target, place) => source.save(target, place))
  let child: ChildProcess | undefined
  let view: View | undefined
  let looked = 0
  let failed = 0
  let looking = false
  let drops = 0
  let painted = 0
  let settings: OverlaySettings = { pinned: true, focusOnly: false }
  let settingsLoaded = false
  let hostFocused = true
  let hovered = false
  const hostNames = (source.hostNames ?? []).map((name) => name.toLowerCase())
  const isHost = (name: string) => hostNames.length === 0 || hostNames.includes(name.toLowerCase())

  const close = () => {
    child?.stdin?.end()
    child = undefined
  }

  const paint = () => {
    if (!child?.stdin?.writable || !view || child.stdin.writableLength > 0) return
    const frame = stage.frame(view, Date.now(), hovered)
    if (frame) {
      // The hover toolbar takes the pill's place under the pet.
      if (frame.tools) frame.label = null
      child.stdin.write(
        JSON.stringify({ ...frame, drags: drops, pinned: settings.pinned, focusOnly: settings.focusOnly, hostFocused }) + "\n",
      )
    }
  }

  const open = () => {
    const window = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-STA", "-Command", script], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    })
    child = window
    drops = 0
    let pending = ""
    window.stdout!.setEncoding("utf8").on("data", (chunk: string) => {
      const lines = (pending + chunk).split("\n")
      pending = lines.pop()!
      for (const line of lines) {
        let event:
          | Pointer
          | ({ type: "screen" } & Screen)
          | { type: "busy" }
          | { type: "hover"; hovered: boolean }
          | { type: "foreground"; name: string }
          | { type: "command"; action: "pin" | "focus" }
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        // Another OpenCode process already shows the window.
        if (event.type === "busy") failed = Date.now()
        else if (event.type === "screen") stage.resize(event)
        else if (event.type === "hover") {
          hovered = event.hovered
          painted = 0
        } else if (event.type === "foreground") {
          const name = String(event.name ?? "")
          // Clicking the transparent overlay's own toolbar must not hide it.
          if (name && !["powershell", "pwsh"].includes(name.toLowerCase())) {
            hostFocused = isHost(name)
            painted = 0
          }
        } else if (event.type === "command") {
          if (event.action === "pin") settings = { ...settings, pinned: !settings.pinned }
          else if (event.action === "focus") settings = { ...settings, focusOnly: !settings.focusOnly }
          painted = 0
          void Promise.resolve(source.updateSettings?.({ ...settings })).catch(() => {})
        }
        else stage.pointer(event, Date.now())
        if (event.type === "up") drops++
        // Not on `move`: the drop that follows it decides where the window goes.
        if (event.type !== "move") paint()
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
      if (!settingsLoaded) {
        settingsLoaded = true
        const saved = await Promise.resolve(source.settings?.()).catch(() => undefined)
        if (saved) settings = { ...settings, ...saved }
      }
      view = await source.view().catch(() => view)
      looking = false
      if (!view) {
        hovered = false
        close()
      }
      else if (!child && Date.now() - failed >= RETRY) open()
    }
    if (!stage.travelling() && Date.now() - painted < FRAME) return
    painted = Date.now()
    paint()
  }

  const timer = process.platform === "win32" ? setInterval(() => void tick(), MOVING) : undefined
  timer?.unref()
  return () => {
    clearInterval(timer)
    close()
  }
}
