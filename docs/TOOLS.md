# Tools and deep Windows features

Extends `ARCHITECTURE.md` with the same conventions. Types are in `src/core/types.ts`.

| Command | Args | Returns / behaviour |
|---|---|---|
| `doc_get` / `doc_put` | `name: DocName` / `name, value` | JSON documents, one file each, atomic writes. Unknown names are refused. `doc_put` then broadcasts `doc: { name, value }` |
| `clips_get` | | `Clip[]`, newest first, at most 24 |
| `clip_use` | `id` | puts it back on the clipboard |
| `clips_clear` | | |
| `search` | `query, kind: FileKind \| null` | up to 40 `Hit`s: Start-menu apps first, then files. Case-insensitive, all words must match |
| `file_info` | `paths` | `Hit[]` for those that exist |
| `open_path` / `reveal_path` | `path` | opens with the default app (or an http(s) URL in the browser, no other scheme) / selects in Explorer |
| `hide_search` | | hides the search window |
| `download_ready` | | whether yt-dlp was found (PATH, WinGet links, or `<app data>/bin`) |
| `download_start` | `url, audioOnly: boolean, premiere: boolean` | id. http(s) only. Saves to Downloads. premiere = H.264/AAC MP4 |
| `downloads_get` | | `Download[]` of this session |
| `panel_get` / `panel_set` | / `brightness?: number, warmth?: number` (0..1) | `Panel`. Brightness over WMI (null if unsupported), warmth over a gamma ramp, reset on quit |
| `open_settings` | `page: SettingsPage` | opens the matching ms-settings page from a fixed list |
| `power` | `action: PowerAction` | the UI confirms restart and shutdown first |
| `record_toggle` | | Win+Alt+R (Xbox Game Bar) |
| `call_get` / `ring_get` | | `Call \| null`, `Ring \| null`. Read from the buttons in the windows of Discord and WhatsApp (English names only), and only while the app makes a sound, uses the microphone or shows a notification |
| `call_action` | `action: 'mute' \| 'deafen' \| 'leave' \| 'accept' \| 'decline'` | Presses the app's own button. Mute and deafen fall back to Discord's shortcut. Rejects with a sentence when there is no such button |
| `devices_get` / `device_use` | / `id` | `Devices`; makes a speaker or microphone the default for everything, calls included |
| `junk_scan` / `junk_clean` | / `ids` | `Junk[]`: user temp, thumbnail cache, crash dumps, recycle bin / bytes freed |
| `drives_get` / `usage_scan` | / `path` | `Drive[]` / 40 largest children of a folder |
| `installed_get` / `uninstall` | / `id` | from the Uninstall registry keys / starts that app's own uninstaller, with its own prompts |

Events: `covered: boolean` (wallpaper and overlay, while another app fills the screen), `ring: Ring | null`, `notch-toggle` (overlay, Ctrl+Alt+N), `clips: Clip[]`, `downloads: Download[]`, `message: Message`, `call: Call | null`, `guard: { site: string }`,
`shelf-drop: string[]` (paths dropped on the overlay window). Broadcast to all windows.

- **Search window:** label `search`, 720x480, frameless, transparent, always on top, centred in the top third, hidden until
  Alt+Space; hides on blur. Emits `search-open` to itself when shown. Only registered while `parts.search`.
- **Clipboard:** only while `parts.clipboard`. Memory only, never written to disk. Honours
  `ExcludeClipboardContentFromMonitorProcessing` and `CanIncludeInClipboardHistory = 0`, which password managers set.
- **Messages:** only while `parts.messages`, through UserNotificationListener. If Windows denies access, log and stay quiet.
- **Guard:** while `focus.endsAt` is in the future and `guard.on`, when the foreground window belongs to a known browser and its title
  matches a site, close that tab with Ctrl+W and emit `guard`. Re-check the foreground window right before sending; at most one per 2 s.
- **Turbo:** `state.turbo` switches to the High performance power plan; the previous plan is remembered on disk and restored when off, on
  quit, and at next start after a crash.
- **Cleaning:** never follows links or junctions, only deletes files unchanged for 24 hours, skips files in use, only ever inside the
  fixed locations. Scans run off the main thread.
- **Native drag and drop** is on for `overlay` only. `main` uses HTML5 drag and drop.
