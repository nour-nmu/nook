# Installs Nook on this machine, starts it, and checks that the desktop pieces really appear. Used by CI, never by the app.
$ErrorActionPreference = 'Stop'
$out = New-Item -ItemType Directory -Force smoke
$setup = Get-ChildItem src-tauri/target/release/bundle/nsis/*.exe | Select-Object -First 1
function Installed { Get-ChildItem "$env:LOCALAPPDATA/Nook/*.exe" -ErrorAction SilentlyContinue | Where-Object Name -NotLike 'uninstall*' | Select-Object -First 1 }

# Nook and the browser processes it started: memory without what they share, and processor time while nobody does anything.
function Measure-Nook($label, $app) {
  $all = Get-CimInstance Win32_Process
  $ids = @($app.Id); $web = $all | Where-Object Name -EQ 'msedgewebview2.exe'
  do { $more = @($web | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | ForEach-Object { [int]$_.ProcessId }); $ids += $more } while ($more)
  $busy = { (Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum }
  $each = { $t = @{}; Get-Process -Id $ids -ErrorAction SilentlyContinue | ForEach-Object { $t[$_.Id] = $_.TotalProcessorTime.TotalSeconds }; $t }
  $was = & $each; $from = & $busy; Start-Sleep 20; $cpu = ((& $busy) - $from) / 20 / [Environment]::ProcessorCount * 100; $is = & $each
  $private = Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $_.IDProcess -in $ids }
  $parts = $private | ForEach-Object { $id = $_.IDProcess; $kind = if (($all | Where-Object ProcessId -EQ $id).CommandLine -match '--type=([\w-]+)') { $Matches[1] } else { $_.Name }; "$kind $([int]($_.WorkingSetPrivate / 1MB)) MB $([math]::Round(($is[[int]$id] - $was[[int]$id]) / 20 / [Environment]::ProcessorCount * 100, 2))%" }
  "${label}: $([int](($private | Measure-Object WorkingSetPrivate -Sum).Sum / 1MB)) MB, $([math]::Round($cpu, 2))% CPU of $([Environment]::ProcessorCount) cores ($($parts -join ', '))" | Tee-Object "$out/memory.txt" -Append
}

# The newest release, to compare with and to install over, like somebody who updates.
try { Invoke-WebRequest 'https://github.com/nour-nmu/nook/releases/latest/download/Nook-Setup.exe' -OutFile "$env:RUNNER_TEMP/old.exe" } catch { "No release to compare with: $_" }
if (Test-Path "$env:RUNNER_TEMP/old.exe") {
  Start-Process "$env:RUNNER_TEMP/old.exe" -ArgumentList '/S' -Wait
  $app = Start-Process (Installed).FullName -PassThru; Start-Sleep 25
  Measure-Nook "Released $((Installed).VersionInfo.ProductVersion)" $app
}
Start-Process $setup.FullName -ArgumentList '/S' -Wait
Remove-Item -Recurse -Force "$env:APPDATA/app.nook.desktop" -ErrorAction SilentlyContinue
$exe = Installed
if (-not $exe) { throw 'The installer did not install Nook' }

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class Win {
  delegate bool Each(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Each f, IntPtr p);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, int x, int y, uint data, UIntPtr extra);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(700); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
  public static string Front() { var h = GetForegroundWindow(); var c = new StringBuilder(100); var t = new StringBuilder(100); GetClassName(h, c, 100); GetWindowText(h, t, 100); uint p; GetWindowThreadProcessId(h, out p); return c + " '" + t + "' pid " + p; }
  /// How often any window of the process appears or disappears while nobody touches anything.
  public static int Blinks(uint pid, int ms) {
    int changes = 0; string last = null; var end = DateTime.UtcNow.AddMilliseconds(ms);
    while (DateTime.UtcNow < end) {
      var now = new StringBuilder();
      EnumWindows((h, p) => { uint owner; GetWindowThreadProcessId(h, out owner); if (owner == pid && IsWindowVisible(h)) now.Append(h).Append(' '); return true; }, IntPtr.Zero);
      var key = string.Join(" ", new SortedSet<string>(now.ToString().Split(' ')));
      if (last != null && key != last) changes++;
      last = key; System.Threading.Thread.Sleep(15);
    }
    return changes;
  }
  public static int Shown(uint pid) { int n = 0; EnumWindows((h, p) => { uint owner; GetWindowThreadProcessId(h, out owner); if (owner == pid && IsWindowVisible(h)) n++; return true; }, IntPtr.Zero); return n; }
  [StructLayout(LayoutKind.Sequential)] struct IconInfo { public bool icon; public int x, y; public IntPtr mask, color; }
  [DllImport("user32.dll")] static extern IntPtr LoadCursor(IntPtr module, int id);
  [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr icon, out IconInfo info);
  /// Where the arrow clicks. Windows' own arrow clicks at its tip, close to 0,0.
  public static string ArrowHotspot() { IconInfo i; GetIconInfo(LoadCursor(IntPtr.Zero, 32512), out i); return i.x + "," + i.y; }
  public static bool TaskbarVisible() { return IsWindowVisible(FindWindow("Shell_TrayWnd", null)); }
  public static List<string> Of(uint pid) {
    var found = new List<string>();
    Each add = (h, p) => { uint owner; GetWindowThreadProcessId(h, out owner); if (owner == pid) { var s = new StringBuilder(200); GetWindowText(h, s, 200); if (s.Length > 0) found.Add(s + (IsWindowVisible(h) ? " (visible)" : " (hidden)")); } return true; };
    EnumWindows((h, p) => { add(h, p); EnumChildWindows(h, add, p); return true; }, IntPtr.Zero);
    return found;
  }
}
'@
[void][Win]::SetProcessDPIAware()
function Shot($name) {
  $b = [Windows.Forms.SystemInformation]::VirtualScreen
  $img = New-Object Drawing.Bitmap $b.Width, $b.Height
  $g = [Drawing.Graphics]::FromImage($img)
  $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
  $img.Save("$out/$name.png"); $g.Dispose(); $img.Dispose()
}

Shot '0-before'
$app = Start-Process $exe.FullName -PassThru
Start-Sleep 25
Shot '1-first-run'
$windows = [Win]::Of($app.Id)
$windows | Tee-Object "$out/windows.txt"
[void][Win]::SetCursorPos([int]([Windows.Forms.SystemInformation]::PrimaryMonitorSize.Width / 2), 3)
Start-Sleep 3
Shot '2-notch'
$app.Refresh()
Measure-Nook "This version $($exe.VersionInfo.ProductVersion)" $app
Get-ChildItem "$env:APPDATA/app.nook.desktop" -Filter *.log -ErrorAction SilentlyContinue | Copy-Item -Destination $out
Get-Content "$out/*.log" -ErrorAction SilentlyContinue
if ($app.HasExited) { throw "Nook closed by itself with code $($app.ExitCode)" }
if (($windows | Where-Object { $_ -like '*(visible)*' }).Count -lt 3) { throw 'Expected the app, the widgets and the overlay to be visible' }

# A crash must not cost anyone their taskbar: hide it, kill Nook, start it again with the setting off.
$state = "$env:APPDATA/app.nook.desktop/state.json"
Stop-Process -Id $app.Id -Force; Start-Sleep 3
$s = Get-Content $state -Raw | ConvertFrom-Json
$s.parts.dock = $true; $s.parts.replaceTaskbar = $true
$s | ConvertTo-Json -Depth 20 | Set-Content $state -Encoding utf8NoBOM
$app = Start-Process $exe.FullName -PassThru; Start-Sleep 12
Shot '3-no-taskbar'
if ([Win]::TaskbarVisible()) { throw 'The taskbar was not hidden' }
Stop-Process -Id $app.Id -Force; Start-Sleep 2
$s.parts.dock = $false; $s.parts.replaceTaskbar = $false
$s | ConvertTo-Json -Depth 20 | Set-Content $state -Encoding utf8NoBOM
$app = Start-Process $exe.FullName -PassThru; Start-Sleep 12
if (-not [Win]::TaskbarVisible()) { throw 'The taskbar did not come back after a crash' }
Shot '4-taskbar-back'

# Nook must never blink: not over a small window, not over the desktop, not while the notch or a widget has the focus.
$middle = [int]([Windows.Forms.SystemInformation]::PrimaryMonitorSize.Width / 2)
$blinks = 0
function Steady($what) {
  Start-Sleep 1
  $n = [Win]::Blinks($app.Id, 3000); $script:blinks += $n
  "$what`: $n blinks, front window $([Win]::Front())" | Tee-Object "$out/blinks.txt" -Append
}
$small = Start-Process notepad -PassThru; Start-Sleep 3
Steady 'small window in front'
[Win]::Click($middle, 3); Steady 'notch open over a small window'
[Win]::Click($middle - 156, 24); Steady 'notch clicked over a small window'
(New-Object -ComObject Shell.Application).MinimizeAll(); Start-Sleep 1
[Win]::Click(300, 640); Steady 'desktop clicked'
[Win]::Click($middle, 3); [Win]::Click($middle - 156, 24); Steady 'notch clicked over the desktop'
[Win]::Click($middle + 340, 60); Steady 'widget clicked'
Stop-Process -Id $small.Id -ErrorAction SilentlyContinue

# The same with Nook's own window open, and under a layer like the ones graphics drivers draw over the whole screen.
Start-Process $exe.FullName; Start-Sleep 4
[Win]::Click($middle, 3); [Win]::Click($middle - 156, 24); Steady 'notch clicked with the app open'
[Win]::Click($middle - 120, 24); Steady 'notch tab changed with the app open'
Shot '4b-app-and-notch'
$form = @'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Windows.Forms.Primitives, System.ComponentModel.Primitives, System.Drawing.Primitives 'public class Layer : System.Windows.Forms.Form { public static int Ex; protected override System.Windows.Forms.CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= Ex; return p; } } }'
[Layer]::Ex = EXSTYLE
$f = New-Object Layer; $f.Text = 'Smoke'; $f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'
$f.Bounds = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $f.BackColor = 'Navy'; if (EXSTYLE) { $f.Opacity = 0.05; $f.TopMost = $true }
$f.Add_Shown({ if (-not EXSTYLE) { $f.Activate() } }); [Windows.Forms.Application]::Run($f)
'@
function Form($ex) { $form.Replace('EXSTYLE', $ex) | Set-Content "$out/form.ps1"; Start-Process pwsh -ArgumentList '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-File', "$out/form.ps1" -PassThru }
$shown = [Win]::Shown($app.Id)
$layer = Form '0x08080020'; Start-Sleep 6
Steady 'under a click-through layer'
[Win]::Click(300, 640); Steady 'desktop clicked under the layer'
[Win]::Click($middle, 3); [Win]::Click($middle - 156, 24); Steady 'notch clicked under the layer'
$under = [Win]::Shown($app.Id)
Stop-Process -Id $layer.Id -ErrorAction SilentlyContinue; Start-Sleep 1
$movie = Form '0'; Start-Sleep 6
[Win]::Click(300, 640); Steady 'full-screen app in front'
$covered = [Win]::Shown($app.Id); Shot '4c-full-screen'
Stop-Process -Id $movie.Id -ErrorAction SilentlyContinue; Start-Sleep 2
"Nook windows shown: $shown, under the layer $under, behind a full-screen app $covered, after it $([Win]::Shown($app.Id))" | Tee-Object "$out/blinks.txt" -Append

# The user's own wallpaper and cursor, the startup entry, and the notch over a maximised window.
$arrow = [Win]::ArrowHotspot()
Stop-Process -Id $app.Id -Force; Start-Sleep 2
$media = New-Item -ItemType Directory -Force "$env:APPDATA/app.nook.desktop/media"
function Picture($file, $w, $h, $color) {
  $img = New-Object Drawing.Bitmap $w, $h; $g = [Drawing.Graphics]::FromImage($img)
  $g.Clear($color); $g.FillEllipse([Drawing.Brushes]::Gold, $w / 4, $h / 4, $w / 2, $h / 2); $img.Save("$media/$file"); $g.Dispose(); $img.Dispose()
}
$paper = '0123456789abcdef0123456789abcdef.png'; $tip = 'fedcba9876543210fedcba9876543210.png'
Picture $paper 1600 900 ([Drawing.Color]::DarkRed); Picture $tip 64 64 ([Drawing.Color]::Transparent)
$s = Get-Content $state -Raw | ConvertFrom-Json
$set = @{
  own = @(@{ id = "own:$paper"; file = $paper; kind = 'image'; name = 'Test'; thumb = ''; accent = '#ffd000'; tint = '#802020'; dark = '#100404' })
  scene = "own:$paper"; effect = 'still'; cursor = @{ file = $tip; size = 32; hotX = 0.5; hotY = 0.5 }
}
$set.Keys | ForEach-Object { $s | Add-Member -Force $_ $set[$_] }
$s.parts.autostart = $true
$s | ConvertTo-Json -Depth 20 | Set-Content $state -Encoding utf8NoBOM
$app = Start-Process $exe.FullName -ArgumentList '--autostart' -PassThru; Start-Sleep 12
Shot '4d-own-wallpaper'
$seen = (New-Object Drawing.Bitmap "$out/4d-own-wallpaper.png").GetPixel(60, [int]([Windows.Forms.SystemInformation]::PrimaryMonitorSize.Height * 0.7))
if ($seen.R -lt 100 -or $seen.G -gt 60) { throw "The own wallpaper is not shown, the pixel is $seen" }
$own = [Win]::ArrowHotspot()
"Cursor hotspot before $arrow, with an own cursor $own" | Tee-Object "$out/blinks.txt" -Append
if ($own -eq $arrow) { throw 'The own cursor was not used' }
$run = 'HKCU:/Software/Microsoft/Windows/CurrentVersion/Run'
$entry = (Get-ItemProperty $run).Nook
if ($entry -notlike '*nook.exe*--autostart*') { throw "Starting with Windows is not set up: $entry" }
$big = Start-Process notepad -WindowStyle Maximized -PassThru; Start-Sleep 4
Shot '4e-maximised'
Stop-Process -Id $big.Id -ErrorAction SilentlyContinue

# A whole update, with this PC playing GitHub: the message, one click, and Nook is back with everything it had.
$site = New-Item -ItemType Directory -Force "$env:RUNNER_TEMP/site"
Copy-Item $setup.FullName "$site/Nook-Setup.exe"
$hash = (Get-FileHash "$site/Nook-Setup.exe" -Algorithm SHA256).Hash.ToLower()
@{ tag_name = 'v99.0.0'; body = "- A test of the update"; assets = @(@{ name = 'Nook-Setup.exe'; size = (Get-Item "$site/Nook-Setup.exe").Length; digest = "sha256:$hash"; browser_download_url = 'http://127.0.0.1:8099/Nook-Setup.exe' }) } |
  ConvertTo-Json -Depth 5 | Set-Content "$site/latest.json" -Encoding utf8NoBOM
$server = Start-Process python -ArgumentList '-m', 'http.server', '8099', '--bind', '127.0.0.1', '--directory', $site -PassThru -WindowStyle Hidden
Stop-Process -Id $app.Id -Force; Start-Sleep 2
$env:NOOK_UPDATE_URL = 'http://127.0.0.1:8099/latest.json'
$app = Start-Process $exe.FullName -ArgumentList '--autostart' -PassThru
$env:NOOK_UPDATE_URL = $null
Start-Sleep 35
Shot '4f-update'
$before = (Get-Content $state -Raw | ConvertFrom-Json).own[0].id
$area = [Windows.Forms.SystemInformation]::WorkingArea
[Win]::Click($area.Right - 80, $area.Bottom - 54); Start-Sleep 1
Shot '4g-updating'
if (-not $app.WaitForExit(60000)) { Get-Content "$env:APPDATA/app.nook.desktop/nook.log"; throw 'Clicking Update did not start the update' }
$new = $null
foreach ($i in 1..60) { $new = Get-CimInstance Win32_Process -Filter "Name = 'nook.exe'" | Where-Object CommandLine -Like '*--updated*' | Select-Object -First 1; if ($new) { break }; Start-Sleep 1 }
if (-not $new) { throw 'Nook did not come back after the update' }
$app = Get-Process -Id $new.ProcessId; Start-Sleep 12
Shot '4h-updated'
if ((Get-Content $state -Raw | ConvertFrom-Json).own[0].id -ne $before) { throw 'The update lost the settings' }
if ((Get-ItemProperty $run).Nook -notlike '*--autostart*') { throw 'The update lost the startup entry' }
"Updated by itself: $($new.CommandLine)" | Tee-Object "$out/blinks.txt" -Append
Stop-Process -Id $server.Id -ErrorAction SilentlyContinue

# Only widgets, on the wallpaper from Windows, which then changes while Nook runs.
Add-Type '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool SystemParametersInfo(uint what, uint n, string path, uint flags);' -Name Desk -Namespace Native
function Spot($name) { $i = New-Object Drawing.Bitmap "$out/$name.png"; $p = $i.GetPixel(300, 100); $i.Dispose(); $p }
Stop-Process -Id $app.Id -Force; Start-Sleep 2
$s = Get-Content $state -Raw | ConvertFrom-Json
$s.parts.wallpaper = $false
$s | ConvertTo-Json -Depth 20 | Set-Content $state -Encoding utf8NoBOM
$app = Start-Process $exe.FullName -ArgumentList '--autostart' -PassThru; Start-Sleep 12
Shot '4i-windows-wallpaper'
$seen = Spot '4i-windows-wallpaper'
if ($seen.B -le $seen.R) { throw "The Windows wallpaper is not shown, the pixel is $seen" }
$green = New-Object Drawing.Bitmap 1600, 900; $g = [Drawing.Graphics]::FromImage($green); $g.Clear([Drawing.Color]::SeaGreen); $green.Save("$env:RUNNER_TEMP/green.bmp", [Drawing.Imaging.ImageFormat]::Bmp); $g.Dispose(); $green.Dispose()
[void][Native.Desk]::SystemParametersInfo(20, 0, "$env:RUNNER_TEMP\green.bmp", 3); Start-Sleep 8
Shot '4j-windows-wallpaper-changed'
$seen = Spot '4j-windows-wallpaper-changed'
if ($seen.G -le $seen.R -or $seen.G -le $seen.B) { throw "The changed Windows wallpaper is not shown, the pixel is $seen" }
# Another program's live wallpaper, placed where such programs put it. Nook has to leave it alone and let it shine through.
@'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Name Under -Namespace Native -MemberDefinition @"
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
[DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr h, IntPtr p);
[DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr h, uint c, byte a, uint f);
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int i, int v);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
"@
$b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
# It is a child window before anyone sees it, like those of real programs. Otherwise it would count as a full-screen app.
$f = New-Object Windows.Forms.Form; $f.TopLevel = $false; $f.FormBorderStyle = 'None'; $f.Bounds = $b; $f.BackColor = 'Purple'
# PowerShell would pass $null as an empty title, which no window has.
$any = [NullString]::Value
$desktop = [Native.Under]::FindWindow('Progman', $any)
$icons = [Native.Under]::FindWindowEx($desktop, [IntPtr]::Zero, 'SHELLDLL_DefView', $any)
[void][Native.Under]::SetWindowLong($f.Handle, -20, [Native.Under]::GetWindowLong($f.Handle, -20) -bor 0x80000)
[void][Native.Under]::SetLayeredWindowAttributes($f.Handle, 0, 255, 2)
[void][Native.Under]::SetParent($f.Handle, $desktop)
[void][Native.Under]::SetWindowPos($f.Handle, $icons, 0, 0, $b.Width, $b.Height, 0x70)
"icons $icons, parent is the desktop: $([Native.Under]::GetParent($f.Handle) -eq $desktop)" | Set-Content "$PSScriptRoot/live.txt"
[Windows.Forms.Application]::Run()
'@ | Set-Content "$out/live.ps1"
$known = @(Get-Content "$env:APPDATA/app.nook.desktop/nook.log").Count
$live = Start-Process pwsh -ArgumentList '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-File', "$out/live.ps1" -PassThru; Start-Sleep 12
Shot '4k-live-wallpaper'
$placed = Get-Content "$out/live.txt"; $placed
if ($placed -like 'icons 0*' -or $placed -notlike '*True') { throw 'The stand-in for a live wallpaper is not on the desktop, so this proves nothing' }
$news = Get-Content "$env:APPDATA/app.nook.desktop/nook.log" | Select-Object -Skip $known; $news
if (-not ($news -match 'another program shows a live one')) { throw 'Nook did not notice the live wallpaper of another program' }
if ($news -match 'hidden for full screen') { throw 'Nook took the live wallpaper of another program for a full-screen app' }
# Everything that belongs on top of it still is: the icons on the left, the widgets on the right and the taskbar below.
# The picture shows the plain colour under this layer, as Windows does not draw the stand-in itself here.
$shot = [Drawing.Bitmap]::new("$((Resolve-Path $out).Path)/4k-live-wallpaper.png")
function Apart($p, $r, $g, $b) { [math]::Abs($p.R - $r) + [math]::Abs($p.G - $g) + [math]::Abs($p.B - $b) -gt 60 }
foreach ($area in @(@('icons', 10, 10, 60, 60), @('widgets', ($shot.Width - 250), 30, 200, 90), @('taskbar', 200, ($shot.Height - 40), 300, 30))) {
  $name, $x0, $y0, $w, $h = $area; $other = 0; $all = 0
  for ($x = $x0; $x -lt $x0 + $w; $x += 3) { for ($y = $y0; $y -lt $y0 + $h; $y += 3) { $all++; $p = $shot.GetPixel($x, $y); if ((Apart $p 128 0 128) -and (Apart $p 46 139 87)) { $other++ } } }
  "Over a live wallpaper, ${name}: $([int](100 * $other / $all))% drawn"
  if ($other / $all -lt 0.1) { throw "The live wallpaper of another program hides the $name" }
}
$shot.Dispose()
Stop-Process -Id $live.Id -ErrorAction SilentlyContinue; Start-Sleep 4

# Calls, with a stand-in for Discord that has the same buttons: it rings, is accepted in the notch, and is left there.
Measure-Nook 'Without a wallpaper' $app
$done = "$env:RUNNER_TEMP/calls.txt"
@'
using System; using System.Drawing; using System.IO; using System.Windows.Forms;
public class Discord : Form {
  readonly string log; readonly FlowLayoutPanel panel = new FlowLayoutPanel { Dock = DockStyle.Fill };
  Discord(string path) {
    log = path; Text = "Discord"; StartPosition = FormStartPosition.Manual; Bounds = new Rectangle(40, 300, 420, 200); Controls.Add(panel);
    Show("Incoming Call", "Mochi"); Press("Decline", "declined", Close); Press("Join Call", "accepted", Talk);
  }
  void Talk() {
    panel.Controls.Clear(); Show("Voice Connected", "General / Cat club");
    Press("Mute", "muted", null); Press("Deafen", "deafened", null); Press("Disconnect", "left", panel.Controls.Clear);
  }
  void Show(params string[] all) { foreach (var t in all) panel.Controls.Add(new Label { Text = t, AutoSize = true }); }
  void Press(string name, string note, Action then) {
    var b = new Button { Text = name, AutoSize = true }; panel.Controls.Add(b);
    b.Click += delegate { File.AppendAllText(log, note + " "); if (note == "muted") b.Text = "Unmute"; if (then != null) BeginInvoke(then); };
  }
  [STAThread] static void Main(string[] a) { Application.Run(new Discord(a[0])); }
}
'@ | Set-Content "$env:RUNNER_TEMP/discord.cs"
powershell -NoProfile -Command "Add-Type -Path '$env:RUNNER_TEMP/discord.cs' -ReferencedAssemblies System.Windows.Forms, System.Drawing -OutputType WindowsApplication -OutputAssembly '$env:RUNNER_TEMP/Discord.exe'"
$talk = Start-Process "$env:RUNNER_TEMP/Discord.exe" -ArgumentList $done -PassThru; Start-Sleep 12
Shot '4l-ringing'
[Win]::Click($middle + 160, 42); Start-Sleep 9
if (-not (Test-Path $done) -or (Get-Content $done -Raw) -notlike '*accepted*') { Get-Content "$env:APPDATA/app.nook.desktop/nook.log"; throw 'Accepting in the notch did not reach the calling app' }
[void][Win]::SetCursorPos($middle, 3); Start-Sleep 1
[Win]::Click($middle - 192, 24); Start-Sleep 1
Shot '4m-in-a-call'
[Win]::Click($middle - 33, 112); Start-Sleep 2
"Calls: $(Get-Content $done -Raw)" | Tee-Object "$out/blinks.txt" -Append
if ((Get-Content $done -Raw) -notlike '*left*') { throw 'Leaving in the notch did not reach the calling app' }
Stop-Process -Id $talk.Id -ErrorAction SilentlyContinue; Start-Sleep 5

# The bare desktop: icons, widgets and wallpaper, after Win+D. Then search, opened by its shortcut.
Add-Type '[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);' -Name Keys -Namespace Native
function Press($held, $key) {
  [Native.Keys]::keybd_event($held, 0, 0, [UIntPtr]::Zero); [Native.Keys]::keybd_event($key, 0, 0, [UIntPtr]::Zero)
  [Native.Keys]::keybd_event($key, 0, 2, [UIntPtr]::Zero); [Native.Keys]::keybd_event($held, 0, 2, [UIntPtr]::Zero)
}
[void][Win]::SetCursorPos(500, 400)
Press 0x5B 0x44; Start-Sleep 4
Shot '5-desktop'
Press 0x12 0x20; Start-Sleep 2
[Windows.Forms.SendKeys]::SendWait('notepad'); Start-Sleep 3
Shot '6-search'
[Windows.Forms.SendKeys]::SendWait('{ESC}'); Start-Sleep 1
Get-Content "$env:APPDATA/app.nook.desktop/nook.log" -ErrorAction SilentlyContinue | Tee-Object "$out/nook-end.log"
Start-Process $exe.FullName -ArgumentList '--quit' -Wait
if (-not $app.WaitForExit(10000)) { throw 'Nook did not quit when asked' }
Start-Sleep 2
Shot '7-after-quit'
if (-not [Win]::TaskbarVisible()) { throw 'The taskbar is gone after quitting' }
if ([Win]::ArrowHotspot() -ne $arrow) { throw 'The cursor did not come back after quitting' }

$uninstall = Get-ChildItem "$env:LOCALAPPDATA/Nook/uninstall*.exe" | Select-Object -First 1
Start-Process $uninstall.FullName -ArgumentList '/S' -Wait; Start-Sleep 5
if (Test-Path $exe.FullName) { throw 'Uninstalling left Nook behind' }
if ((Get-ItemProperty $run).Nook) { throw 'Uninstalling left the startup entry behind' }
if ($under -lt $shown) { throw 'A click-through layer hid the notch' }
if ($covered -lt $shown) { throw 'The notch is gone over a full-screen app' }
if ($blinks) { throw "Nook blinked $blinks times" }
'Smoke test passed'
