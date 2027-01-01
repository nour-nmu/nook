# Nook

Make your Windows desktop feel like yours. Pick a look, and the wallpaper, widgets and cat change together. Or use your own pictures, videos and cursor.

![Nook](docs/nook.png)

## What it does

- **Looks:** 22 looks to mix with 22 painted wallpapers, 9 materials, and rain, snow, fog, dust, fireflies, petals, leaves, meteors or bubbles.
- **Your own:** use only the widgets and keep the wallpaper from Windows or another live wallpaper app, or any picture or video as wallpaper, any picture, `.cur` or `.ani` as cursor, or one of 8 cursor shapes in any colour. Accent, font, corners, see-through, blur and dimming are yours too. Your Windows cursor stays unless you pick another.
- **Notch:** move the mouse to the top of the screen for music with live lyrics, a volume for every app, a timer, tasks, the clipboard, a file shelf and shortcuts. Over a window it shrinks to a thin line that never takes clicks; rest the mouse on it to open it.
- **In games:** the notch also works over games and full-screen apps, with the mouse or **Ctrl + Alt + N**. Games in exclusive full screen cannot be drawn over; choose "borderless" in the game.
- **Calls:** accept or decline Discord and WhatsApp calls in the notch. In a Discord call it shows the voice channel, with Mute, Deafen and Leave. The apps have to be in English.
- **Sound devices:** choose the speaker and the microphone under Volume.
- **Quick settings:** sound, brightness, night light and power, from the button in the notch.
- **Dock:** optional and off at first, so your own taskbar stays as it is. Turn it on in Settings. It can also replace the Windows taskbar.
- **Widgets:** 20 of them, in four sizes: clock, round clock, calendar, weather, music, today, sticky note, focus timer, this PC, world clock, year, quick launch, kind words, breathe, your cat, water, habits, moon, countdown and photos.
- **Cat:** 15 breeds. It walks on your windows, follows the mouse or naps, and closes distracting tabs during a focus session.
- **Space:** notes, an endless drawing and mood board with background removal, and a week planner.
- **Tools:** search with Alt + Space, video downloads, reminders, a reading list, screen recording.
- **Boost:** clean up, see what fills your drive, uninstall apps, turbo mode for games.

## Install

1. Download [Nook-Setup.exe](https://github.com/nour-nmu/nook/releases/latest/download/Nook-Setup.exe). Windows 10 or 11, 64-bit.
2. Open it. The app is not signed, so Windows shows "Windows protected your PC". Press **More info**, then **Run anyway**.

After that Nook updates itself: it tells you about a new version, and **Update** installs it and starts Nook again.

To start it with Windows: **Settings**, first switch. To go back: **Settings**, **Quit Nook and restore my desktop**. Uninstall it from Windows Settings like any other app.

Video downloads need [yt-dlp](https://github.com/yt-dlp/yt-dlp) (`winget install yt-dlp`).

## Privacy

Everything stays on your PC. Nook contacts lrclib.net (song name and artist, for lyrics) open-meteo.com (your city, for weather) and github.com (to look for a new version), and you can turn each of them off. Clipboard history is never written to disk.

## Develop

Needs Node 22 and Rust. On Windows also the Visual Studio C++ build tools.

```sh
npm ci
npm run dev                          # the whole desktop in a browser, with sample data
npm test                             # logic
npm run test:e2e                     # clicks through the app
cd src-tauri && cargo test -p nook-core
npx tauri dev                        # the real app, on Windows
npx tauri build                      # the installer
```

**To release:** raise the version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json` and both `Cargo.toml` files, add its points to `CHANGELOG.md`, and merge. GitHub tests it and publishes the release.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together, [docs/TOOLS.md](docs/TOOLS.md) the Windows features, [docs/CUSTOM.md](docs/CUSTOM.md) own wallpapers and cursors.
