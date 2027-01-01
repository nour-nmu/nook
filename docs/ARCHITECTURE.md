# Nook architecture

Tauri 2 app for Windows 10/11. Rust owns the operating system, TypeScript (Preact) owns every pixel.

## Windows (webviews)

All load `index.html` and choose their surface from the window label.

| Label | Where | Contents | Clicks |
|---|---|---|---|
| `wallpaper` | parented behind the desktop icons (WorkerW/Progman) | animated scene + weather effect | none |
| `desktop` | primary monitor, transparent, kept at the bottom of the z-order | widgets | only on hit rects |
| `overlay` | primary monitor, transparent, always on top, no taskbar entry | notch, dock, cat | only on hit rects |
| `main` | normal frameless resizable 1080x700 window, hidden until opened | the app | normal |

Transparent windows are click-through except over the rects the UI registers with `set_hit_rects`.
Rust polls the cursor (about 60 Hz) and toggles `set_ignore_cursor_events` per window. While a mouse button is held the current
setting is kept, so drags do not break. The overlay hides while another app is full screen on the primary monitor.

## Commands (`invoke`, camelCase args from JS)

| Command | Args | Returns |
|---|---|---|
| `state_get` | | `State \| null` (null on first run) |
| `state_patch` | `patch: object` (shallow merge of top-level keys) | nothing; saves atomically (debounced), emits `state`, reconciles the OS |
| `media_get` | | `Media \| null` |
| `media_control` | `action: MediaAction, positionMs?: number` | |
| `audio_get` | | `AudioSession[]`, first is the master with id `master` |
| `audio_set` | `id, volume (0..1), muted` | |
| `apps_get` | | `App[]`: pinned first (in order), then other running apps |
| `app_activate` | `path` | focus, or minimise when already active; launches when not running |
| `set_hit_rects` | `rects: Rect[]` CSS px relative to the calling window | |
| `open_start` | | opens the Start menu |
| `show_main` | `tab: MainTab` | shows + focuses `main`, emits `tab` to it |
| `lyrics_get` | `artist, title, durationMs` | LRC text or null (lrclib.net) |
| `weather_get` | `city` | `Weather \| null` (open-meteo.com) |
| `update_get` | | `Update`: the running version, and the newer one if there is one |
| `update_check` | | looks now; the answer arrives as `update` |
| `update_install` | | downloads, verifies and runs the installer, which quits Nook, replaces it and starts it again |
| `quit` | | restores the desktop and exits |

## Events (Rust to UI)

| Event | Payload | Target |
|---|---|---|
| `state` | full `State` | all |
| `media` | `Media \| null` on change | all |
| `apps` | `App[]` on change | overlay |
| `cursor` | `{x, y}` CSS px, at most 60 Hz, only when moved | overlay |
| `windows` | `Rect[]` CSS px of visible normal top-level windows, front to back, on change | overlay |
| `tab` | `MainTab` | main |
| `update` | `Update` on change | all |

## State fields Rust reads

`parts.*` (show/hide webviews, taskbar, autostart), `cursor`, `pinned`. `overlay` shows if notch, dock or cat is on.
Everything else is opaque. Types are in `src/core/types.ts`.

## Safety rules

- Nothing permanent happens to the PC. The original wallpaper setting is never written. The taskbar and cursors are restored on
  quit, on panic, and at next start after a crash. `replaceTaskbar` and `autostart` default to off.
- Only lrclib.net, open-meteo.com and github.com are contacted, only for lyrics, weather and updates. No telemetry.
- An update must be newer, lie in the releases of this repository, and match the size and SHA-256 that GitHub's API gives for it.
  This guards against damaged and swapped files, not against someone who can publish releases in the repository.
  `NOOK_UPDATE_URL` replaces the address for the Windows test and only accepts `http://127.0.0.1:`.
- A native failure is logged and degrades that one feature. It never panics across a command.

## Behaviour worth knowing

- Click-through is toggled with Win32 rather than `set_ignore_cursor_events`, which re-shows the window and would steal focus.
- A drag that starts outside the overlay can still reach its hit rects, so files can be dropped on the notch.
- `replaceTaskbar` only takes effect while the dock is on and the overlay page has reported its hit rects. Nobody ends up with neither bar.
- `nook.exe --quit` restores the taskbar, cursors and power plan. The installer and uninstaller call it first.
- The wallpaper, widgets, dock and cat live on the primary monitor only.
- The log is `%APPDATA%\app.nook.desktop\nook.log`.
