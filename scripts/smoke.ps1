# Installs Nook on this machine, starts it, and checks that the desktop pieces really appear. Used by CI, never by the app.
$ErrorActionPreference = 'Stop'
$out = New-Item -ItemType Directory -Force smoke
$setup = Get-ChildItem src-tauri/target/release/bundle/nsis/*.exe | Select-Object -First 1
Start-Process $setup.FullName -ArgumentList '/S' -Wait
$exe = Get-ChildItem "$env:LOCALAPPDATA/Nook/*.exe" | Where-Object Name -NotLike 'uninstall*' | Select-Object -First 1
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
# Memory of Nook and the browser processes it started, without what they share.
$all = Get-CimInstance Win32_Process
$ids = @($app.Id)
$web = $all | Where-Object Name -EQ 'msedgewebview2.exe'
do { $more = @($web | Where-Object { $_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids } | ForEach-Object { [int]$_.ProcessId }); $ids += $more } while ($more)
$private = Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $_.IDProcess -in $ids }
$private | ForEach-Object { $id = $_.IDProcess; $kind = if (($all | Where-Object ProcessId -EQ $id).CommandLine -match '--type=([\w-]+)') { $Matches[1] } else { $_.Name }; "$([int]($_.WorkingSetPrivate / 1MB)) MB  $kind" } | Tee-Object "$out/memory.txt"
"Total: $([int](($private | Measure-Object WorkingSetPrivate -Sum).Sum / 1MB)) MB" | Tee-Object "$out/memory.txt" -Append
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

$uninstall = Get-ChildItem "$env:LOCALAPPDATA/Nook/uninstall*.exe" | Select-Object -First 1
Start-Process $uninstall.FullName -ArgumentList '/S' -Wait; Start-Sleep 5
if (Test-Path $exe.FullName) { throw 'Uninstalling left Nook behind' }
'Smoke test passed'
