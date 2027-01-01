# Own wallpapers, own cursors, system figures

Extends `ARCHITECTURE.md` and `TOOLS.md` with the same conventions.

| Command | Args | Returns / behaviour |
|---|---|---|
| `media_save` | raw request body (the bytes), header `ext` | file name `<id>.<ext>` below `<app data>/media/`. Rust picks the id. Allowed: png, jpg, webp, gif, mp4, webm, cur, ani. The content must match the extension. At most 400 MB. Rejects with a readable message |
| `media_delete` | `name` | deletes one file of that folder. Only names `media_save` could have made |
| `media_dir` | | absolute path of the folder. The UI turns `dir\name` into a URL with `convertFileSrc` |
| `stats_get` | | `Stats { cpu: 0..1, memory: 0..1, uptimeMs }`. `cpu` is the load since the previous call |
| `weather_get` | `city` | `Weather` also has `days: { date: 'YYYY-MM-DD', code, minC, maxC }[]`, five days starting today |

- The asset protocol serves `<app data>/media/*` and nothing else. The CSP allows it for `img-src` and `media-src`.
- **State field `cursor`:** `null` (the user's own Windows cursor, the default) or `{ file: string, size: number, hotX: number, hotY: number }`.
  `file` is a name from `media_save`. `size` is 16..128 px at 100% scaling. `hotX`/`hotY` are 0..1 of the picture and only used for png;
  `.cur` and `.ani` files carry their own hotspot. Anything else, the hex string of older versions included, counts as `null`.
  A missing or broken file is logged and leaves the user's cursor alone. The UI draws all built-in shapes itself and saves them as png.
- **`parts.autostart`:** writes the current user's Run key. A start from there never opens the app window.
- **Full screen:** the overlay hides, and `covered` is sent, only for another program's full-screen window. The decision never depends on
  Nook's own windows or on whether they are visible.
- The `cursor` event is sent at up to 60 Hz.
